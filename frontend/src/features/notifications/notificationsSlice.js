import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import {
  acceptFriendRequest,
  cancelFriendRequest,
  rejectFriendRequest,
} from '../friends/friendsSlice';
import { notificationsApi } from '../../services/api';

const initialState = {
  items: [],
  unreadCount: 0,
  total: 0,
  panelOpen: false,
  status: 'idle',
  error: null,
  info: null,
};

function getToken(getState) {
  return getState().auth.accessToken;
}

function isIncomingFriendRequest(notification) {
  return (
    notification?.type === 'friend_request' &&
    typeof notification.message === 'string' &&
    notification.message.toLowerCase().includes('sent you a friend request')
  );
}

function markRequestNotificationsHandled(state, referenceId, notificationId) {
  state.items = state.items.map((notification) => {
    const matchesId = notificationId && notification.id === notificationId;
    const matchesRequest =
      referenceId &&
      notification.referenceId === referenceId &&
      isIncomingFriendRequest(notification);
    if (!matchesId && !matchesRequest) return notification;
    if (!notification.isRead && state.unreadCount > 0) {
      state.unreadCount -= 1;
    }
    return { ...notification, isHandled: true, isRead: true };
  });
}

export const loadNotifications = createAsyncThunk(
  'notifications/load',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await notificationsApi.list(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadUnreadCount = createAsyncThunk(
  'notifications/unreadCount',
  async (_, { getState, rejectWithValue }) => {
    try {
      const data = await notificationsApi.list(getToken(getState), {
        limit: 1,
        skip: 0,
      });
      return { unreadCount: data.unreadCount ?? 0 };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const markNotificationRead = createAsyncThunk(
  'notifications/markRead',
  async (notificationId, { getState, rejectWithValue }) => {
    try {
      return await notificationsApi.markRead(notificationId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const markAllNotificationsRead = createAsyncThunk(
  'notifications/markAllRead',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await notificationsApi.markAllRead(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const clearAllNotifications = createAsyncThunk(
  'notifications/clearAll',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await notificationsApi.clearAll(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    setPanelOpen(state, action) {
      state.panelOpen = Boolean(action.payload);
    },
    togglePanel(state) {
      state.panelOpen = !state.panelOpen;
    },
    friendRequestNotificationHandled(state, action) {
      const payload = action.payload || {};
      markRequestNotificationsHandled(state, payload.referenceId, payload.id);
    },
    notificationReceived(state, action) {
      const incoming = action.payload;
      if (!incoming?.id) return;
      const exists = state.items.some((n) => n.id === incoming.id);
      if (!exists) {
        state.items = [incoming, ...state.items];
        if (!incoming.isRead) {
          state.unreadCount += 1;
          state.total += 1;
        }
      }
    },
    clearNotificationsMessages(state) {
      state.error = null;
      state.info = null;
    },
    resetNotificationsState() {
      return initialState;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadNotifications.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadNotifications.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items = action.payload.notifications || [];
        state.unreadCount = action.payload.unreadCount ?? 0;
        state.total = action.payload.total ?? state.items.length;
      })
      .addCase(loadNotifications.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load notifications';
      })
      .addCase(loadUnreadCount.fulfilled, (state, action) => {
        state.unreadCount = action.payload.unreadCount ?? 0;
      })
      .addCase(markNotificationRead.fulfilled, (state, action) => {
        const updated = action.payload.notification;
        state.items = state.items.map((n) =>
          n.id === updated.id ? { ...n, ...updated, isRead: true } : n,
        );
        state.unreadCount = action.payload.unreadCount ?? state.unreadCount;
      })
      .addCase(markAllNotificationsRead.fulfilled, (state, action) => {
        state.items = state.items.map((n) => ({ ...n, isRead: true }));
        state.unreadCount = action.payload.unreadCount ?? 0;
        state.info = action.payload.message || 'All notifications marked as read.';
      })
      .addCase(clearAllNotifications.fulfilled, (state, action) => {
        state.items = [];
        state.unreadCount = 0;
        state.total = 0;
        state.info = action.payload.message || 'All notifications cleared.';
      })
      .addCase(markNotificationRead.rejected, (state, action) => {
        state.error = action.payload || 'Failed to mark notification read';
      })
      .addCase(markAllNotificationsRead.rejected, (state, action) => {
        state.error = action.payload || 'Failed to mark all read';
      })
      .addCase(clearAllNotifications.rejected, (state, action) => {
        state.error = action.payload || 'Failed to clear notifications';
      })
      .addCase(acceptFriendRequest.fulfilled, (state, action) => {
        markRequestNotificationsHandled(state, action.meta.arg);
      })
      .addCase(rejectFriendRequest.fulfilled, (state, action) => {
        markRequestNotificationsHandled(state, action.meta.arg);
      })
      .addCase(cancelFriendRequest.fulfilled, (state, action) => {
        markRequestNotificationsHandled(state, action.meta.arg);
      });
  },
});

export const {
  setPanelOpen,
  togglePanel,
  friendRequestNotificationHandled,
  notificationReceived,
  clearNotificationsMessages,
  resetNotificationsState,
} = notificationsSlice.actions;

export default notificationsSlice.reducer;
