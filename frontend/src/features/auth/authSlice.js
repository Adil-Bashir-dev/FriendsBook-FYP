import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { authApi } from '../../services/api';

const storedAccess = localStorage.getItem('fb_access_token');
const storedRefresh = localStorage.getItem('fb_refresh_token');
const storedUser = localStorage.getItem('fb_user');

const initialState = {
  user: storedUser ? JSON.parse(storedUser) : null,
  accessToken: storedAccess || null,
  refreshToken: storedRefresh || null,
  status: 'idle',
  error: null,
  info: null,
  pendingEmail: null,
  otpPurpose: null,
  /** When the last sent OTP stops working, on this device's clock. 0: expired, null: none sent. */
  otpExpiresAt: null,
};

function persistSession(accessToken, refreshToken, user) {
  if (accessToken) localStorage.setItem('fb_access_token', accessToken);
  if (refreshToken) localStorage.setItem('fb_refresh_token', refreshToken);
  if (user) localStorage.setItem('fb_user', JSON.stringify(user));
}

function clearSessionStorage() {
  localStorage.removeItem('fb_access_token');
  localStorage.removeItem('fb_refresh_token');
  localStorage.removeItem('fb_user');
}

/** The server says how long the OTP is valid, so a wrong clock on this device does not matter. */
function withOtpDeadline(data) {
  const seconds = data?.otpExpiresInSeconds;
  return { ...data, otpExpiresAt: seconds > 0 ? Date.now() + seconds * 1000 : null };
}

export const registerUser = createAsyncThunk(
  'auth/register',
  async (payload, { rejectWithValue }) => {
    try {
      return withOtpDeadline(await authApi.register(payload));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const verifyOtp = createAsyncThunk(
  'auth/verifyOtp',
  async (payload, { rejectWithValue }) => {
    try {
      return await authApi.verifyOtp(payload);
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loginUser = createAsyncThunk(
  'auth/login',
  async (payload, { rejectWithValue }) => {
    try {
      return await authApi.login(payload);
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const forgotPassword = createAsyncThunk(
  'auth/forgotPassword',
  async (payload, { rejectWithValue }) => {
    try {
      return withOtpDeadline(await authApi.forgotPassword(payload));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const resetPassword = createAsyncThunk(
  'auth/resetPassword',
  async (payload, { rejectWithValue }) => {
    try {
      return await authApi.resetPassword(payload);
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const resendOtp = createAsyncThunk(
  'auth/resendOtp',
  async (payload, { rejectWithValue }) => {
    try {
      return withOtpDeadline(await authApi.resendOtp(payload));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const fetchCurrentUser = createAsyncThunk(
  'auth/me',
  async (_, { getState, rejectWithValue }) => {
    try {
      const token = getState().auth.accessToken;
      return await authApi.me(token);
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const logoutUser = createAsyncThunk(
  'auth/logout',
  async (_, { getState }) => {
    const token = getState().auth.accessToken;
    if (token) {
      try {
        await authApi.logout(token);
      } catch {
        // Clear local session even if API logout fails
      }
    }
    return true;
  },
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    clearAuthMessages(state) {
      state.error = null;
      state.info = null;
    },
    setPendingEmail(state, action) {
      state.pendingEmail = action.payload.email;
      state.otpPurpose = action.payload.purpose;
    },
    userProfileUpdated(state, action) {
      const next = action.payload?.user;
      if (!next?.id || state.user?.id !== next.id) return;
      state.user = { ...state.user, ...next };
      localStorage.setItem('fb_user', JSON.stringify(state.user));
    },
    /** The signed-in user's own account, as just returned by the server. */
    currentUserLoaded(state, action) {
      if (!state.accessToken || !action.payload?.id) return;
      state.user = action.payload;
      localStorage.setItem('fb_user', JSON.stringify(state.user));
    },
    tokensRefreshed(state, action) {
      state.accessToken = action.payload.accessToken;
      state.refreshToken = action.payload.refreshToken;
      persistSession(state.accessToken, state.refreshToken, state.user);
    },
    setSessionFromGoogle(state, action) {
      state.accessToken = action.payload.accessToken;
      state.refreshToken = action.payload.refreshToken;
      state.user = action.payload.user || null;
      persistSession(
        action.payload.accessToken,
        action.payload.refreshToken,
        action.payload.user || null,
      );
    },
  },
  extraReducers: (builder) => {
    const pending = (state) => {
      state.status = 'loading';
      state.error = null;
      state.info = null;
    };
    const rejected = (state, action) => {
      state.status = 'failed';
      state.error = action.payload || 'Something went wrong';
    };
    /** The server has the last word on expiry, whatever the countdown shows. */
    const otpRejected = (state, action) => {
      rejected(state, action);
      if (String(action.payload).startsWith('OTP expired')) state.otpExpiresAt = 0;
    };

    builder
      .addCase(registerUser.pending, pending)
      .addCase(registerUser.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.info = action.payload.message;
        state.pendingEmail = action.payload.email;
        state.otpPurpose = 'registration';
        state.otpExpiresAt = action.payload.otpExpiresAt;
      })
      .addCase(registerUser.rejected, rejected)
      .addCase(verifyOtp.pending, pending)
      .addCase(verifyOtp.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.info = action.payload.message;
        state.otpExpiresAt = null;
      })
      .addCase(verifyOtp.rejected, otpRejected)
      .addCase(loginUser.pending, pending)
      .addCase(loginUser.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.user = action.payload.user;
        state.accessToken = action.payload.accessToken;
        state.refreshToken = action.payload.refreshToken;
        state.info = action.payload.message;
        persistSession(
          action.payload.accessToken,
          action.payload.refreshToken,
          action.payload.user,
        );
      })
      .addCase(loginUser.rejected, rejected)
      .addCase(forgotPassword.pending, pending)
      .addCase(forgotPassword.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.info = action.payload.message;
        state.otpPurpose = 'password_reset';
        state.otpExpiresAt = action.payload.otpExpiresAt;
      })
      .addCase(forgotPassword.rejected, rejected)
      .addCase(resetPassword.pending, pending)
      .addCase(resetPassword.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.info = action.payload.message;
        state.otpExpiresAt = null;
      })
      .addCase(resetPassword.rejected, otpRejected)
      .addCase(resendOtp.pending, pending)
      .addCase(resendOtp.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.info = action.payload.message;
        state.otpExpiresAt = action.payload.otpExpiresAt;
      })
      .addCase(resendOtp.rejected, rejected)
      .addCase(fetchCurrentUser.fulfilled, (state, action) => {
        state.user = action.payload;
        localStorage.setItem('fb_user', JSON.stringify(action.payload));
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.user = null;
        state.accessToken = null;
        state.refreshToken = null;
        state.status = 'idle';
        state.error = null;
        state.info = null;
        clearSessionStorage();
      });
  },
});

export const {
  clearAuthMessages,
  currentUserLoaded,
  setPendingEmail,
  setSessionFromGoogle,
  tokensRefreshed,
  userProfileUpdated: authUserUpdated,
} = authSlice.actions;
export default authSlice.reducer;
