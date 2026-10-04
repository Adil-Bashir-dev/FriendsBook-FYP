import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { friendsApi } from '../../services/api';

const initialState = {
  friends: [],
  incoming: [],
  outgoing: [],
  searchResults: [],
  searchQuery: '',
  selectedProfile: null,
  followers: [],
  following: [],
  status: 'idle',
  error: null,
  info: null,
};

function getToken(getState) {
  return getState().auth.accessToken;
}

export const searchUsers = createAsyncThunk(
  'friends/search',
  async (q, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.searchUsers(q, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadFriends = createAsyncThunk(
  'friends/list',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.listFriends(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadRequests = createAsyncThunk(
  'friends/requests',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.listRequests('all', getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const sendFriendRequest = createAsyncThunk(
  'friends/sendRequest',
  async (receiverId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.sendRequest(receiverId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const acceptFriendRequest = createAsyncThunk(
  'friends/accept',
  async (requestId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.acceptRequest(requestId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const rejectFriendRequest = createAsyncThunk(
  'friends/reject',
  async (requestId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.rejectRequest(requestId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const cancelFriendRequest = createAsyncThunk(
  'friends/cancel',
  async (requestId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.cancelRequest(requestId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadUserProfile = createAsyncThunk(
  'friends/profile',
  async (userId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.getUser(userId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const followUser = createAsyncThunk(
  'friends/follow',
  async (userId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.follow(userId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const unfollowUser = createAsyncThunk(
  'friends/unfollow',
  async (userId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.unfollow(userId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadFollowers = createAsyncThunk(
  'friends/followers',
  async (userId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.listFollowers(userId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadFollowing = createAsyncThunk(
  'friends/following',
  async (userId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.listFollowing(userId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

const friendsSlice = createSlice({
  name: 'friends',
  initialState,
  reducers: {
    clearFriendsMessages(state) {
      state.error = null;
      state.info = null;
    },
    clearSearchResults(state) {
      state.searchResults = [];
      state.searchQuery = '';
    },
  },
  extraReducers: (builder) => {
    const pending = (state) => {
      state.status = 'loading';
      state.error = null;
    };
    const rejected = (state, action) => {
      state.status = 'failed';
      state.error = action.payload || 'Request failed';
    };

    builder
      .addCase(searchUsers.pending, (state, action) => {
        state.status = 'loading';
        state.error = null;
        state.searchQuery = action.meta.arg;
      })
      .addCase(searchUsers.fulfilled, (state, action) => {
        if (action.meta.arg !== state.searchQuery) return;
        state.status = 'succeeded';
        state.searchResults = action.payload.users || [];
      })
      .addCase(searchUsers.rejected, (state, action) => {
        if (action.meta.arg !== state.searchQuery) return;
        rejected(state, action);
      })
      .addCase(loadFriends.fulfilled, (state, action) => {
        state.friends = action.payload.friends || [];
      })
      .addCase(loadRequests.fulfilled, (state, action) => {
        const me = action.meta.arg;
        void me;
        const requests = action.payload.requests || [];
        // Split using stored auth is handled in page; keep all and filter in UI via sender/receiver
        state.incoming = requests;
        state.outgoing = requests;
      })
      .addCase(sendFriendRequest.fulfilled, (state, action) => {
        state.info = action.payload.message;
      })
      .addCase(sendFriendRequest.rejected, rejected)
      .addCase(acceptFriendRequest.fulfilled, (state, action) => {
        state.info = action.payload.message;
        const id = action.meta.arg;
        state.incoming = state.incoming.filter((request) => request.id !== id);
        state.outgoing = state.outgoing.filter((request) => request.id !== id);
      })
      .addCase(rejectFriendRequest.fulfilled, (state, action) => {
        state.info = action.payload.message;
        const id = action.meta.arg;
        state.incoming = state.incoming.filter((request) => request.id !== id);
        state.outgoing = state.outgoing.filter((request) => request.id !== id);
      })
      .addCase(cancelFriendRequest.fulfilled, (state, action) => {
        state.info = action.payload.message;
        const id = action.meta.arg;
        state.incoming = state.incoming.filter((request) => request.id !== id);
        state.outgoing = state.outgoing.filter((request) => request.id !== id);
      })
      .addCase(loadUserProfile.fulfilled, (state, action) => {
        state.selectedProfile = action.payload;
      })
      .addCase(followUser.fulfilled, (state, action) => {
        state.info = action.payload.message;
        if (state.selectedProfile?.relationship) {
          state.selectedProfile.relationship.isFollowing = true;
        }
      })
      .addCase(unfollowUser.fulfilled, (state, action) => {
        state.info = action.payload.message;
        if (state.selectedProfile?.relationship) {
          state.selectedProfile.relationship.isFollowing = false;
        }
      })
      .addCase(loadFollowers.fulfilled, (state, action) => {
        state.followers = action.payload.followers || [];
      })
      .addCase(loadFollowing.fulfilled, (state, action) => {
        state.following = action.payload.following || [];
      });
  },
});

export const { clearFriendsMessages, clearSearchResults } = friendsSlice.actions;
export default friendsSlice.reducer;
