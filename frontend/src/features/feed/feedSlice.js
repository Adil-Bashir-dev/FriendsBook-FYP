import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { feedApi } from '../../services/api';
import { withFreshToken } from '../marketplace/freshToken';
import { withUpdatedUser } from '../../utils/patchUser';

const initialState = {
  items: [],
  status: 'idle',
  nextCursor: null,
  /** Only the server decides this: nothing is left to recommend. */
  exhausted: false,
  moreStatus: 'idle',
  /** A post opened from a notification that is not in the loaded feed. */
  openedPost: null,
  error: null,
  info: null,
  commentsByPost: {},
  likersByPost: {},
  sharersByPost: {},
  commentsByReel: {},
  likersByReel: {},
  sharersByReel: {},
  reelOverlays: {},
  createStatus: 'idle',
  profileUserId: null,
  profilePosts: [],
  profileStatus: 'idle',
};

function postOf(item) {
  if (item.itemType === 'share') return item.share?.post;
  return item.itemType === 'post' ? item.post : null;
}

/** A shared post counts as that post, so it never appears next to its original. */
function itemKey(item) {
  if (item.itemType === 'reel') return `reel-${item.reel?.id}`;
  return `post-${postOf(item)?.id}`;
}

function appendItems(current, incoming) {
  const seen = new Set(current.map(itemKey));
  return [
    ...current,
    ...incoming.filter((item) => {
      const key = itemKey(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  ];
}

/** Marks the post as shared where it already is, or puts it on top. */
function showShare(state, share) {
  if (!share.post) return;
  let found = false;
  state.items = state.items.map((item) => {
    const post = postOf(item);
    if (post?.id !== share.post.id) return item;
    found = true;
    return { ...item, itemType: 'share', share: { ...share, post } };
  });
  if (!found) state.items = [{ itemType: 'share', share }, ...state.items];
}

const REACTION_KEYS = [
  'likes',
  'loves',
  'smiles',
  'dislikes',
  'likeCount',
  'dislikeCount',
  'reactionCount',
  'reactionVersion',
  'viewerReaction',
];

/** Answers and live events can arrive out of order: never replace reactions with older ones. */
function keepNewestReactions(current, next) {
  if ((next.reactionVersion ?? 0) >= (current.reactionVersion ?? 0)) return next;
  return { ...next, ...Object.fromEntries(REACTION_KEYS.map((key) => [key, current[key]])) };
}

function patchStoredPost(state, postId, patch) {
  const updater = (post) => keepNewestReactions(post, patch(post));
  if (state.openedPost?.id === postId) state.openedPost = updater(state.openedPost);
  state.items = state.items.map((item) => {
    if (item.itemType === 'post' && item.post?.id === postId) {
      return { ...item, post: updater(item.post) };
    }
    if (item.itemType === 'share' && item.share?.post?.id === postId) {
      return {
        ...item,
        share: { ...item.share, post: updater(item.share.post) },
      };
    }
    return item;
  });
  state.profilePosts = state.profilePosts.map((post) =>
    post.id === postId ? updater(post) : post,
  );
}

function removeStoredPost(state, postId) {
  if (state.openedPost?.id === postId) state.openedPost = null;
  state.items = state.items.filter((item) => {
    if (item.itemType === 'post' && item.post?.id === postId) return false;
    if (item.itemType === 'share' && item.share?.post?.id === postId) return false;
    return true;
  });
  state.profilePosts = state.profilePosts.filter((post) => post.id !== postId);
}

function getToken(getState) {
  return getState().auth.accessToken;
}

export const loadFeed = createAsyncThunk(
  'feed/load',
  async (_, { getState, dispatch, rejectWithValue }) => {
    try {
      return await withFreshToken((token) => feedApi.getFeed(token), {
        ...getState().auth,
        dispatch,
      });
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

/** The next page. The cursor is the argument so that an outdated answer can be recognised. */
export const loadMoreFeed = createAsyncThunk(
  'feed/loadMore',
  async (cursor, { getState, dispatch, rejectWithValue }) => {
    try {
      return await withFreshToken((token) => feedApi.getFeed(token, cursor), {
        ...getState().auth,
        dispatch,
      });
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
  {
    condition: (cursor, { getState }) => {
      const { nextCursor, moreStatus, status } = getState().feed;
      return Boolean(cursor) && cursor === nextCursor && moreStatus !== 'loading' && status !== 'loading';
    },
  },
);

export const createPost = createAsyncThunk(
  'feed/createPost',
  async ({ content, files, backgroundColor }, { getState, rejectWithValue }) => {
    try {
      return await feedApi.createPost(
        { content, files, backgroundColor },
        getToken(getState),
      );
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

/** Adds or switches the viewer's reaction; `reaction: null` takes it back. */
export const reactToPost = createAsyncThunk(
  'feed/reactToPost',
  async ({ postId, reaction }, { getState, rejectWithValue }) => {
    try {
      const token = getToken(getState);
      return reaction
        ? await feedApi.reactToPost(postId, reaction, token)
        : await feedApi.removeReaction(postId, token);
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

export const loadPostLikers = createAsyncThunk(
  'feed/loadPostLikers',
  async (postId, { getState, rejectWithValue }) => {
    try {
      const data = await feedApi.listLikers(postId, getToken(getState));
      return { postId, users: data.users || [] };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadPostSharers = createAsyncThunk(
  'feed/loadPostSharers',
  async (postId, { getState, rejectWithValue }) => {
    try {
      const data = await feedApi.listSharers(postId, getToken(getState));
      return { postId, shares: data.shares || [] };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const sharePost = createAsyncThunk(
  'feed/sharePost',
  async (postId, { getState, rejectWithValue }) => {
    try {
      return await feedApi.sharePost(postId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadAuthorPosts = createAsyncThunk(
  'feed/loadAuthorPosts',
  async (userId, { getState, rejectWithValue }) => {
    try {
      const data = await feedApi.listAuthorPosts(userId, getToken(getState));
      return { userId, posts: data.posts || [] };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const ensurePost = createAsyncThunk(
  'feed/ensurePost',
  async (postId, { getState, rejectWithValue }) => {
    try {
      return await feedApi.getPost(postId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

function mergeReelOverlay(state, reel) {
  if (!reel?.id) return;
  state.reelOverlays = state.reelOverlays || {};
  state.reelOverlays[reel.id] = { ...(state.reelOverlays[reel.id] || {}), ...reel };
}

export const loadReelComments = createAsyncThunk(
  'feed/loadReelComments',
  async (reelId, { getState, rejectWithValue }) => {
    try {
      const data = await feedApi.listReelComments(reelId, getToken(getState));
      return { reelId, comments: data.comments || [] };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadReelLikers = createAsyncThunk(
  'feed/loadReelLikers',
  async (reelId, { getState, rejectWithValue }) => {
    try {
      const data = await feedApi.listReelLikers(reelId, getToken(getState));
      return { reelId, users: data.users || [] };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadReelSharers = createAsyncThunk(
  'feed/loadReelSharers',
  async (reelId, { getState, rejectWithValue }) => {
    try {
      const data = await feedApi.listReelSharers(reelId, getToken(getState));
      return { reelId, shares: data.shares || [] };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const addReelComment = createAsyncThunk(
  'feed/addReelComment',
  async ({ reelId, content }, { getState, rejectWithValue }) => {
    try {
      return await feedApi.addReelComment(reelId, content, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const shareReel = createAsyncThunk(
  'feed/shareReel',
  async (reelId, { getState, rejectWithValue }) => {
    try {
      return await feedApi.shareReel(reelId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const deleteReel = createAsyncThunk(
  'feed/deleteReel',
  async (reelId, { getState, rejectWithValue }) => {
    try {
      await feedApi.deleteReel(reelId, getToken(getState));
      return { reelId };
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

export const unlikeReel = createAsyncThunk(
  'feed/unlikeReel',
  async (reelId, { getState, rejectWithValue }) => {
    try {
      return await feedApi.unlikeReel(reelId, getToken(getState));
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
    userProfileUpdated(state, action) {
      const user = action.payload?.user;
      if (!user?.id) return;
      state.items = state.items.map((item) => {
        if (item.itemType === 'post' && item.post) {
          return {
            ...item,
            post: { ...item.post, author: withUpdatedUser(item.post.author, user) },
          };
        }
        if (item.itemType === 'share' && item.share) {
          const share = {
            ...item.share,
            sharer: withUpdatedUser(item.share.sharer, user),
          };
          if (share.post) {
            share.post = {
              ...share.post,
              author: withUpdatedUser(share.post.author, user),
            };
          }
          return { ...item, share };
        }
        if (item.reel) {
          return {
            ...item,
            reel: { ...item.reel, author: withUpdatedUser(item.reel.author, user) },
          };
        }
        return item;
      });
      state.profilePosts = state.profilePosts.map((post) => ({
        ...post,
        author: withUpdatedUser(post.author, user),
      }));
      Object.keys(state.commentsByPost).forEach((postId) => {
        state.commentsByPost[postId] = (state.commentsByPost[postId] || []).map(
          (comment) => ({
            ...comment,
            author: withUpdatedUser(comment.author, user),
          }),
        );
      });
      const withComment = (content) =>
        content?.latestComment
          ? {
              ...content,
              latestComment: {
                ...content.latestComment,
                author: withUpdatedUser(content.latestComment.author, user),
              },
            }
          : content;
      state.items = state.items.map((item) => {
        if (item.itemType === 'share' && item.share) {
          return { ...item, share: { ...item.share, post: withComment(item.share.post) } };
        }
        if (item.post) return { ...item, post: withComment(item.post) };
        return item.reel ? { ...item, reel: withComment(item.reel) } : item;
      });
      state.profilePosts = state.profilePosts.map(withComment);
      state.openedPost = withComment(state.openedPost);
      state.likersByPost = state.likersByPost || {};
      Object.keys(state.likersByPost).forEach((postId) => {
        state.likersByPost[postId] = (state.likersByPost[postId] || []).map((person) =>
          withUpdatedUser(person, user),
        );
      });
      state.sharersByPost = state.sharersByPost || {};
      Object.keys(state.sharersByPost).forEach((postId) => {
        state.sharersByPost[postId] = (state.sharersByPost[postId] || []).map((share) => ({
          ...share,
          user: withUpdatedUser(share.user, user),
        }));
      });
    },
    feedItemReceived(state, action) {
      const payload = action.payload;
      if (!payload) return;
      if (payload.itemType === 'post' && payload.post) {
        const exists = state.items.some((i) => postOf(i)?.id === payload.post.id);
        if (!exists) {
          state.items = [{ itemType: 'post', post: payload.post }, ...state.items];
        }
      }
      if (payload.itemType === 'share' && payload.share) {
        showShare(state, payload.share);
        const original = payload.share.post;
        if (original) {
          patchStoredPost(state, original.id, (post) => ({
            ...post,
            shareCount: original.shareCount ?? post.shareCount,
            viewerHasShared: original.viewerHasShared ?? post.viewerHasShared,
          }));
        }
      }
      if (payload.itemType === 'post' && payload.post?.authorId === state.profileUserId) {
        const exists = state.profilePosts.some((post) => post.id === payload.post.id);
        if (!exists) {
          state.profilePosts = [payload.post, ...state.profilePosts];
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
    /** A profile went private (or its owner's access rules changed): drop what may no longer be seen. */
    profileVisibilityChanged(state, action) {
      const { userId, canView } = action.payload || {};
      if (!userId || canView) return;
      state.items = state.items.filter(
        (item) => (postOf(item) || item.reel)?.authorId !== userId,
      );
      if (state.openedPost?.authorId === userId) state.openedPost = null;
      if (state.profileUserId === userId) state.profilePosts = [];
    },
    reactionUpdated(state, action) {
      const payload = action.payload;
      if (!payload?.postId) return;
      patchStoredPost(state, payload.postId, (post) => {
        const likes = payload.likes ?? post.likes;
        const loves = payload.loves ?? post.loves;
        const smiles = payload.smiles ?? post.smiles;
        const dislikes = payload.dislikes ?? post.dislikes;
        const currentUserId = payload.currentUserId;
        const has = (list) => Boolean(list?.includes(currentUserId));
        return {
          ...post,
          likeCount: payload.likeCount,
          dislikeCount: payload.dislikeCount,
          commentCount: payload.commentCount ?? post.commentCount,
          reactionCount: payload.reactionCount ?? post.reactionCount,
          reactionVersion: payload.reactionVersion ?? post.reactionVersion,
          likes,
          loves,
          smiles,
          dislikes,
          viewerReaction: currentUserId
            ? (has(likes) && 'like') ||
              (has(loves) && 'love') ||
              (has(smiles) && 'smile') ||
              (has(dislikes) && 'dislike') ||
              null
            : post.viewerReaction,
        };
      });
    },
    commentReceived(state, action) {
      const { postId, comment, commentCount } = action.payload || {};
      if (!postId || !comment?.id) return;
      const existing = state.commentsByPost[postId];
      if (existing && !existing.some((item) => item.id === comment.id)) {
        state.commentsByPost[postId] = [...existing, comment];
      }
      patchStoredPost(state, postId, (post) => ({
        ...post,
        commentCount: commentCount ?? post.commentCount,
        latestComment: comment,
      }));
    },
    postDeleted(state, action) {
      const postId = action.payload?.postId;
      if (!postId) return;
      removeStoredPost(state, postId);
    },
    /** Server re-check of held content: removed items leave the author's view at once. */
    moderationUpdated(state, action) {
      const { contentId, contentType, status, message } = action.payload || {};
      if (!contentId) return;
      if (status === 'rejected') {
        if (contentType === 'post') removeStoredPost(state, contentId);
        if (contentType === 'reel') {
          state.items = state.items.filter(
            (item) => !(item.itemType === 'reel' && item.reel?.id === contentId),
          );
        }
        state.error = message || null;
      } else if (status === 'published') {
        state.info = message || null;
      }
    },
    reelEngagementUpdated(state, action) {
      const { reelId, likeCount, commentCount, shareCount, likes, currentUserId, sharerId } =
        action.payload || {};
      if (!reelId) return;
      const patch = (reel) => ({
        ...reel,
        likeCount: likeCount ?? reel.likeCount,
        commentCount: commentCount ?? reel.commentCount,
        shareCount: shareCount ?? reel.shareCount,
        likes: likes ?? reel.likes,
        viewerHasLiked: currentUserId
          ? (likes || reel.likes || []).includes(currentUserId)
          : reel.viewerHasLiked,
        viewerHasShared:
          sharerId && sharerId === currentUserId ? true : reel.viewerHasShared,
      });
      state.items = state.items.map((item) =>
        item.itemType === 'reel' && item.reel?.id === reelId
          ? { ...item, reel: patch(item.reel) }
          : item,
      );
      state.reelOverlays = state.reelOverlays || {};
      state.reelOverlays[reelId] = patch({
        id: reelId,
        ...(state.reelOverlays[reelId] || {}),
      });
    },
    reelDeleted(state, action) {
      const reelId = action.payload?.reelId;
      if (!reelId) return;
      state.items = state.items.filter(
        (item) => !(item.itemType === 'reel' && item.reel?.id === reelId),
      );
      if (state.reelOverlays) delete state.reelOverlays[reelId];
    },
    reelCommentReceived(state, action) {
      const { reelId, comment, commentCount } = action.payload || {};
      if (!reelId || !comment?.id) return;
      state.commentsByReel = state.commentsByReel || {};
      const existing = state.commentsByReel[reelId];
      if (existing && !existing.some((item) => item.id === comment.id)) {
        state.commentsByReel[reelId] = [...existing, comment];
      }
      state.items = state.items.map((item) =>
        item.itemType === 'reel' && item.reel?.id === reelId
          ? {
              ...item,
              reel: {
                ...item.reel,
                commentCount: commentCount ?? item.reel.commentCount,
                latestComment: comment,
              },
            }
          : item,
      );
      state.reelOverlays = state.reelOverlays || {};
      state.reelOverlays[reelId] = {
        ...(state.reelOverlays[reelId] || {}),
        id: reelId,
        commentCount: commentCount ?? state.reelOverlays[reelId]?.commentCount,
        latestComment: comment,
      };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadFeed.pending, (state) => {
        state.status = 'loading';
        state.error = null;
        // Starting over: a page still on its way belongs to the old list.
        state.nextCursor = null;
        state.exhausted = false;
        state.moreStatus = 'idle';
      })
      .addCase(loadFeed.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items = action.payload.items || [];
        state.nextCursor = action.payload.nextCursor || null;
        state.exhausted = action.payload.exhausted === true;
      })
      .addCase(loadMoreFeed.pending, (state) => {
        state.moreStatus = 'loading';
      })
      .addCase(loadMoreFeed.fulfilled, (state, action) => {
        if (state.nextCursor !== action.meta.arg) return;
        state.moreStatus = 'idle';
        state.items = appendItems(state.items, action.payload.items || []);
        state.nextCursor = action.payload.nextCursor || null;
        state.exhausted = action.payload.exhausted === true;
      })
      .addCase(loadMoreFeed.rejected, (state, action) => {
        if (state.nextCursor !== action.meta.arg) return;
        state.moreStatus = 'failed';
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
          if (post.authorId === state.profileUserId) {
            state.profilePosts = [
              post,
              ...state.profilePosts.filter((item) => item.id !== post.id),
            ];
          }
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
      .addCase(reactToPost.fulfilled, (state, action) => {
        state.error = null;
        if (action.meta.arg.reaction) {
          state.info = action.payload?.message || 'Reaction added.';
        }
        const post = action.payload.post;
        if (post) patchStoredPost(state, post.id, () => post);
      })
      .addCase(reactToPost.rejected, (state, action) => {
        state.error = action.payload || 'Failed to save your reaction';
      })
      .addCase(dislikePost.fulfilled, (state, action) => {
        const post = action.payload.post;
        if (post) patchStoredPost(state, post.id, () => post);
      })
      .addCase(sharePost.fulfilled, (state, action) => {
        state.info = action.payload.message;
        const share = action.payload.share;
        if (share && !action.payload.duplicate) {
          showShare(state, share);
        }
        const original = share?.post;
        if (original) patchStoredPost(state, original.id, () => original);
      })
      .addCase(sharePost.rejected, (state, action) => {
        state.error = action.payload || 'Failed to share post';
      })
      .addCase(deletePost.fulfilled, (state, action) => {
        removeStoredPost(state, action.payload.postId);
        state.info = 'Post deleted.';
      })
      .addCase(deleteReel.fulfilled, (state, action) => {
        const reelId = action.payload.reelId;
        state.items = state.items.filter(
          (item) => !(item.itemType === 'reel' && item.reel?.id === reelId),
        );
        if (state.reelOverlays) delete state.reelOverlays[reelId];
        state.info = 'Reel deleted.';
      })
      .addCase(loadAuthorPosts.pending, (state, action) => {
        state.profileStatus = 'loading';
        if (state.profileUserId !== action.meta.arg) {
          state.profilePosts = [];
        }
      })
      .addCase(loadAuthorPosts.fulfilled, (state, action) => {
        state.profileStatus = 'succeeded';
        state.profileUserId = action.payload.userId;
        state.profilePosts = action.payload.posts;
      })
      .addCase(loadAuthorPosts.rejected, (state, action) => {
        state.profileStatus = 'failed';
        state.error = action.payload || 'Failed to load posts';
      })
      .addCase(ensurePost.fulfilled, (state, action) => {
        const post = action.payload.post;
        if (!post) return;
        let exists = false;
        state.items = state.items.map((item) => {
          if (item.itemType === 'post' && item.post?.id === post.id) {
            exists = true;
            return { ...item, post };
          }
          if (item.itemType === 'share' && item.share?.post?.id === post.id) {
            exists = true;
            return { ...item, share: { ...item.share, post } };
          }
          return item;
        });
        if (!exists) {
          state.openedPost = post;
        }
      })
      .addCase(loadComments.fulfilled, (state, action) => {
        state.commentsByPost[action.payload.postId] = action.payload.comments;
      })
      .addCase(loadPostLikers.fulfilled, (state, action) => {
        state.likersByPost[action.payload.postId] = action.payload.users;
      })
      .addCase(loadPostSharers.fulfilled, (state, action) => {
        state.sharersByPost[action.payload.postId] = action.payload.shares;
      })
      .addCase(addComment.fulfilled, (state, action) => {
        state.error = null;
        if (action.payload.message) {
          state.info = action.payload.message;
        }
        const { comment, post } = action.payload;
        if (post) patchStoredPost(state, post.id, () => post);
        if (comment?.id && post?.id) {
          const list = state.commentsByPost[post.id] || [];
          if (!list.some((item) => item.id === comment.id)) {
            state.commentsByPost[post.id] = [...list, comment];
          }
        }
      })
      .addCase(addComment.rejected, (state, action) => {
        state.error =
          action.payload?.message || action.payload || 'Failed to add comment';
      })
      .addCase(likeReel.fulfilled, (state, action) => {
        const reel = action.payload.reel;
        if (!reel) return;
        state.items = state.items.map((item) =>
          item.itemType === 'reel' && item.reel?.id === reel.id
            ? { ...item, reel }
            : item,
        );
        mergeReelOverlay(state, reel);
      })
      .addCase(unlikeReel.fulfilled, (state, action) => {
        const reel = action.payload.reel;
        if (!reel) return;
        state.items = state.items.map((item) =>
          item.itemType === 'reel' && item.reel?.id === reel.id
            ? { ...item, reel }
            : item,
        );
        mergeReelOverlay(state, reel);
      })
      .addCase(loadReelComments.fulfilled, (state, action) => {
        state.commentsByReel = state.commentsByReel || {};
        state.commentsByReel[action.payload.reelId] = action.payload.comments;
      })
      .addCase(loadReelLikers.fulfilled, (state, action) => {
        state.likersByReel = state.likersByReel || {};
        state.likersByReel[action.payload.reelId] = action.payload.users;
      })
      .addCase(loadReelSharers.fulfilled, (state, action) => {
        state.sharersByReel = state.sharersByReel || {};
        state.sharersByReel[action.payload.reelId] = action.payload.shares;
      })
      .addCase(addReelComment.fulfilled, (state, action) => {
        const { comment, reel } = action.payload || {};
        if (reel) {
          state.items = state.items.map((item) =>
            item.itemType === 'reel' && item.reel?.id === reel.id
              ? { ...item, reel }
              : item,
          );
          mergeReelOverlay(state, reel);
        }
        if (comment?.id && reel?.id) {
          state.commentsByReel = state.commentsByReel || {};
          const list = state.commentsByReel[reel.id] || [];
          if (!list.some((item) => item.id === comment.id)) {
            state.commentsByReel[reel.id] = [...list, comment];
          }
        }
      })
      .addCase(shareReel.fulfilled, (state, action) => {
        const reel = action.payload?.reel;
        if (!reel) return;
        state.items = state.items.map((item) =>
          item.itemType === 'reel' && item.reel?.id === reel.id
            ? { ...item, reel }
            : item,
        );
        mergeReelOverlay(state, reel);
      });
  },
});

export const {
  clearFeedMessages,
  feedItemReceived,
  profileVisibilityChanged,
  reactionUpdated,
  commentReceived,
  postDeleted,
  moderationUpdated,
  reelEngagementUpdated,
  reelCommentReceived,
  reelDeleted,
  userProfileUpdated: feedUserUpdated,
} = feedSlice.actions;
export default feedSlice.reducer;
