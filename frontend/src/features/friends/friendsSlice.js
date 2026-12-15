import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { friendsApi } from '../../services/api';
import { withUpdatedUser } from '../../utils/patchUser';

const initialState = {
  friends: [],
  incoming: [],
  outgoing: [],
  latestRequestsRequestId: null,
  searchResults: [],
  searchQuery: '',
  selectedProfile: null,
  followers: [],
  following: [],
  profileFriends: [],
  profileFriendsUserId: null,
  countsByUser: {},
  status: 'idle',
  error: null,
  info: null,
};

function getToken(getState) {
  return getState().auth.accessToken;
}

async function loadWithRetry(load) {
  try {
    return await load();
  } catch (error) {
    if (error?.message !== 'Failed to fetch') throw error;
    await new Promise((resolve) => setTimeout(resolve, 400));
    return load();
  }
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
      return await loadWithRetry(() => friendsApi.listFriends(getToken(getState)));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadRequests = createAsyncThunk(
  'friends/requests',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await loadWithRetry(() => friendsApi.listRequests('all', getToken(getState)));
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

export const unfriendUser = createAsyncThunk(
  'friends/unfriend',
  async (userId, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.unfriend(userId, getToken(getState));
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

export const loadProfileFriends = createAsyncThunk(
  'friends/loadProfileFriends',
  async (userId, { getState, rejectWithValue }) => {
    try {
      const { accessToken } = getState().auth;
      const data = await friendsApi.listUserFriends(userId, accessToken);
      return { userId, friends: data.friends || [] };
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
    userProfileUpdated(state, action) {
      const user = action.payload?.user;
      if (!user?.id) return;
      const patch = (person) => withUpdatedUser(person, user);
      state.friends = state.friends.map(patch);
      state.followers = state.followers.map(patch);
      state.following = state.following.map(patch);
      state.profileFriends = state.profileFriends.map(patch);
      state.searchResults = state.searchResults.map(patch);
      state.incoming = state.incoming.map((request) => ({
        ...request,
        sender: patch(request.sender),
        receiver: patch(request.receiver),
      }));
      state.outgoing = state.outgoing.map((request) => ({
        ...request,
        sender: patch(request.sender),
        receiver: patch(request.receiver),
      }));
      if (state.selectedProfile?.user) {
        state.selectedProfile.user = patch(state.selectedProfile.user);
        if (state.selectedProfile.user.id === user.id && user.coverPhoto !== undefined) {
          state.selectedProfile.user.coverPhoto = user.coverPhoto;
        }
      }
    },
    socialCountsUpdated(state, action) {
      const { userId, friendCount, followerCount, followingCount } =
        action.payload || {};
      if (!userId) return;
      state.countsByUser[userId] = {
        friendCount,
        followerCount,
        followingCount,
      };
    },
    friendRemoved(state, action) {
      const otherId = String(action.payload || '');
      state.friends = state.friends.filter((friend) => friend.id !== otherId);
      const profile = state.selectedProfile;
      if (profile?.user?.id === otherId && profile.relationship) {
        profile.relationship.isFriend = false;
        profile.relationship.pendingOutgoing = null;
        profile.relationship.pendingIncoming = null;
      }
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
        state.error = null;
        state.friends = action.payload.friends || [];
      })
      .addCase(loadRequests.pending, (state, action) => {
        state.latestRequestsRequestId = action.meta.requestId;
      })
      .addCase(loadRequests.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestRequestsRequestId) return;
        state.error = null;
        const requests = action.payload.requests || [];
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
      .addCase(unfriendUser.fulfilled, (state, action) => {
        state.info = action.payload.message;
        const otherId = action.payload.otherUserId;
        state.friends = state.friends.filter((friend) => friend.id !== otherId);
        const profile = state.selectedProfile;
        if (profile?.user?.id === otherId && profile.relationship) {
          profile.relationship.isFriend = false;
        }
      })
      .addCase(unfriendUser.rejected, rejected)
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
        const userId = action.meta.arg;
        state.countsByUser[userId] = {
          ...(state.countsByUser[userId] || {}),
          followerCount: state.followers.length,
        };
      })
      .addCase(loadFollowing.fulfilled, (state, action) => {
        state.following = action.payload.following || [];
        const userId = action.meta.arg;
        state.countsByUser[userId] = {
          ...(state.countsByUser[userId] || {}),
          followingCount: state.following.length,
        };
      })
      .addCase(loadProfileFriends.fulfilled, (state, action) => {
        state.profileFriends = action.payload.friends || [];
        state.profileFriendsUserId = action.payload.userId;
        state.countsByUser[action.payload.userId] = {
          ...(state.countsByUser[action.payload.userId] || {}),
          friendCount: state.profileFriends.length,
        };
      });
  },
});

export const {
  clearFriendsMessages,
  clearSearchResults,
  friendRemoved,
  userProfileUpdated: friendsUserUpdated,
  socialCountsUpdated,
} = friendsSlice.actions;
export default friendsSlice.reducer;
