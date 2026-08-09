import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { feedApi } from '../../services/api';

const initialState = {
  items: [],
  status: 'idle',
  error: null,
  info: null,
  commentsByPost: {},
  createStatus: 'idle',
};

function getToken(getState) {
  return getState().auth.accessToken;
}

export const loadFeed = createAsyncThunk(
  'feed/load',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await feedApi.getFeed(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const createPost = createAsyncThunk(
  'feed/createPost',
  async ({ content, files }, { getState, rejectWithValue }) => {
    try {
      return await feedApi.createPost({ content, files }, getToken(getState));
    } catch (error) {
      return rejectWithValue({
        message: error.message,
        moderation: error.moderation || error.data?.moderation || null,
      });
    }
  },
);

export const createReel = createAsyncThunk(
  'feed/createReel',
  async ({ caption, file }, { getState, rejectWithValue }) => {
    try {
      return await feedApi.createReel({ caption, file }, getToken(getState));
    } catch (error) {
      return rejectWithValue({
        message: error.message,
        moderation: error.moderation || error.data?.moderation || null,
      });
    }
  },
);

export const likePost = createAsyncThunk(
  'feed/likePost',
  async (postId, { getState, rejectWithValue }) => {
    try {
      return await feedApi.likePost(postId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const dislikePost = createAsyncThunk(
  'feed/dislikePost',
  async (postId, { getState, rejectWithValue }) => {
    try {
      return await feedApi.dislikePost(postId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const deletePost = createAsyncThunk(
  'feed/deletePost',
  async (postId, { getState, rejectWithValue }) => {
    try {
      await feedApi.deletePost(postId, getToken(getState));
      return { postId };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadComments = createAsyncThunk(
  'feed/loadComments',
  async (postId, { getState, rejectWithValue }) => {
    try {
      const data = await feedApi.listComments(postId, getToken(getState));
      return { postId, comments: data.comments || [] };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const addComment = createAsyncThunk(
  'feed/addComment',
  async ({ postId, content }, { getState, rejectWithValue }) => {
    try {
      return await feedApi.addComment(postId, content, getToken(getState));
    } catch (error) {
      return rejectWithValue({
        message: error.message,
        moderation: error.moderation || error.data?.moderation || null,
      });
    }
  },
);

export const reportPost = createAsyncThunk(
  'feed/reportPost',
  async ({ postId, reason }, { getState, rejectWithValue }) => {
    try {
      return await feedApi.reportPost(postId, reason, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const likeReel = createAsyncThunk(
  'feed/likeReel',
  async (reelId, { getState, rejectWithValue }) => {
    try {
      return await feedApi.likeReel(reelId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

const feedSlice = createSlice({
  name: 'feed',
  initialState,
  reducers: {
    clearFeedMessages(state) {
      state.error = null;
      state.info = null;
    },
    feedItemReceived(state, action) {
      const payload = action.payload;
      if (!payload) return;
      if (payload.itemType === 'post' && payload.post) {
        const exists = state.items.some(
          (i) => i.itemType === 'post' && i.post?.id === payload.post.id,
        );
        if (!exists) {
          state.items = [{ itemType: 'post', post: payload.post }, ...state.items];
        }
      }
      if (payload.itemType === 'reel' && payload.reel) {
        const exists = state.items.some(
          (i) => i.itemType === 'reel' && i.reel?.id === payload.reel.id,
        );
        if (!exists) {
          state.items = [{ itemType: 'reel', reel: payload.reel }, ...state.items];
        }
      }
    },
    reactionUpdated(state, action) {
      const payload = action.payload;
      if (!payload?.postId) return;
      state.items = state.items.map((item) => {
        if (item.itemType !== 'post' || item.post?.id !== payload.postId) return item;
        return {
          ...item,
          post: {
            ...item.post,
            likeCount: payload.likeCount,
            dislikeCount: payload.dislikeCount,
            commentCount: payload.commentCount,
            likes: payload.likes,
            dislikes: payload.dislikes,
          },
        };
      });
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadFeed.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadFeed.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items = action.payload.items || [];
      })
      .addCase(loadFeed.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load feed';
      })
      .addCase(createPost.pending, (state) => {
        state.createStatus = 'loading';
      })
      .addCase(createPost.fulfilled, (state, action) => {
        state.createStatus = 'succeeded';
        state.error = null;
        state.info = action.payload.message;
        const post = action.payload.post;
        // Only show PUBLISHED content in the public feed (M4 + M5)
        if (post && post.status === 'PUBLISHED') {
          state.items = [
            { itemType: 'post', post },
            ...state.items.filter(
              (i) => !(i.itemType === 'post' && i.post?.id === post.id),
            ),
          ];
        }
      })
      .addCase(createPost.rejected, (state, action) => {
        state.createStatus = 'failed';
        state.error =
          action.payload?.message || action.payload || 'Failed to create post';
      })
      .addCase(createReel.fulfilled, (state, action) => {
        state.info = action.payload.message;
        if (action.payload.reel) {
          state.items = [
            { itemType: 'reel', reel: action.payload.reel },
            ...state.items.filter(
              (i) => !(i.itemType === 'reel' && i.reel?.id === action.payload.reel.id),
            ),
          ];
        }
      })
      .addCase(createReel.rejected, (state, action) => {
        state.error =
          action.payload?.message || action.payload || 'Failed to create reel';
      })
      .addCase(likePost.fulfilled, (state, action) => {
        const post = action.payload.post;
        state.items = state.items.map((item) =>
          item.itemType === 'post' && item.post?.id === post.id
            ? { ...item, post }
            : item,
        );
      })
      .addCase(dislikePost.fulfilled, (state, action) => {
        const post = action.payload.post;
        state.items = state.items.map((item) =>
          item.itemType === 'post' && item.post?.id === post.id
            ? { ...item, post }
            : item,
        );
      })
      .addCase(deletePost.fulfilled, (state, action) => {
        state.items = state.items.filter(
          (item) => !(item.itemType === 'post' && item.post?.id === action.payload.postId),
        );
        state.info = 'Post deleted.';
      })
      .addCase(loadComments.fulfilled, (state, action) => {
        state.commentsByPost[action.payload.postId] = action.payload.comments;
      })
      .addCase(addComment.fulfilled, (state, action) => {
        state.error = null;
        if (action.payload.message) {
          state.info = action.payload.message;
        }
        const { comment, post } = action.payload;
        const list = state.commentsByPost[post.id] || [];
        state.commentsByPost[post.id] = [...list, comment];
        state.items = state.items.map((item) =>
          item.itemType === 'post' && item.post?.id === post.id
            ? { ...item, post }
            : item,
        );
      })
      .addCase(addComment.rejected, (state, action) => {
        state.error =
          action.payload?.message || action.payload || 'Failed to add comment';
      })
      .addCase(reportPost.fulfilled, (state, action) => {
        state.info = action.payload.message;
        if (action.payload.moderation?.hidden) {
          const postId = action.meta.arg.postId;
          state.items = state.items.filter(
            (item) => !(item.itemType === 'post' && item.post?.id === postId),
          );
        }
      })
      .addCase(likeReel.fulfilled, (state, action) => {
        const reel = action.payload.reel;
        state.items = state.items.map((item) =>
          item.itemType === 'reel' && item.reel?.id === reel.id
            ? { ...item, reel }
            : item,
        );
      });
  },
});

export const { clearFeedMessages, feedItemReceived, reactionUpdated } =
  feedSlice.actions;
export default feedSlice.reducer;
