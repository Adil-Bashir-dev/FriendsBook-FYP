import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { storiesApi } from '../../services/api';
import { withUpdatedUser } from '../../utils/patchUser';

const initialState = {
  rings: [],
  status: 'idle',
  createStatus: 'idle',
  deleteStatus: 'idle',
  error: null,
  info: null,
  viewer: null,
  viewersList: null,
  likedViewerIds: {},
  likingIds: [],
};

function patchStoryInRings(state, storyId, patch) {
  state.rings = state.rings.map((ring) => ({
    ...ring,
    stories: ring.stories.map((story) =>
      story.id === storyId ? { ...story, ...patch } : story,
    ),
  }));
}

function patchOpenViewer(state, storyId, patch) {
  if (!state.viewer?.ring?.stories) return;
  state.viewer = {
    ...state.viewer,
    ring: {
      ...state.viewer.ring,
      stories: state.viewer.ring.stories.map((story) =>
        story.id === storyId ? { ...story, ...patch } : story,
      ),
    },
  };
}

function removeStoryFromState(state, storyId) {
  if (!storyId) return;

  state.rings = state.rings
    .map((ring) => {
      const stories = ring.stories.filter((story) => story.id !== storyId);
      return {
        ...ring,
        stories,
        storyCount: stories.length,
        hasUnseen: stories.some((story) => !story.viewerHasViewed),
      };
    })
    .filter((ring) => ring.stories.length > 0);

  const openStories = state.viewer?.ring?.stories;
  if (!openStories) return;

  const removedIndex = openStories.findIndex((story) => story.id === storyId);
  if (removedIndex === -1) return;

  const stories = openStories.filter((story) => story.id !== storyId);
  if (stories.length === 0) {
    state.viewer = null;
    state.viewersList = null;
    return;
  }

  let index = state.viewer.index || 0;
  if (removedIndex < index) index -= 1;
  if (index >= stories.length) index = stories.length - 1;

  const previousId = openStories[state.viewer.index]?.id;
  state.viewer = {
    ...state.viewer,
    index,
    ring: {
      ...state.viewer.ring,
      stories,
      storyCount: stories.length,
      hasUnseen: stories.some((story) => !story.viewerHasViewed),
    },
  };
  if (previousId === storyId) {
    state.viewersList = null;
  }
}

function storyKey(story) {
  if (story?.id != null) return String(story.id);
  if (story?._id != null) return String(story._id);
  return '';
}

function markRingStoryViewed(state, storyId) {
  const key = String(storyId || '');
  if (!key) return;
  state.rings = state.rings.map((ring) => {
    let touched = false;
    const stories = ring.stories.map((story) => {
      if (storyKey(story) !== key) return story;
      touched = true;
      if (story.viewerHasViewed === true) return story;
      return { ...story, viewerHasViewed: true, _borderOptimistic: true };
    });
    if (!touched) return ring;
    return {
      ...ring,
      stories,
      hasUnseen: stories.some((story) => story.viewerHasViewed !== true),
    };
  });
}

function revertOptimisticRingView(state, storyId) {
  const key = String(storyId || '');
  if (!key) return;
  state.rings = state.rings.map((ring) => {
    let touched = false;
    const stories = ring.stories.map((story) => {
      if (storyKey(story) !== key || !story._borderOptimistic) return story;
      touched = true;
      return { ...story, viewerHasViewed: false, _borderOptimistic: false };
    });
    if (!touched) return ring;
    return {
      ...ring,
      stories,
      hasUnseen: stories.some((story) => story.viewerHasViewed !== true),
    };
  });
}

function moveOwnRingFirst(state, userId) {
  if (!userId) return;
  const index = state.rings.findIndex((ring) => ring.authorId === userId);
  if (index <= 0) return;
  const [own] = state.rings.splice(index, 1);
  state.rings.unshift(own);
}

function getToken(getState) {
  return getState().auth.accessToken;
}

export const loadStories = createAsyncThunk(
  'stories/load',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await storiesApi.list(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const createStory = createAsyncThunk(
  'stories/create',
  async (payload, { getState, rejectWithValue }) => {
    try {
      return await storiesApi.create(payload, getToken(getState));
    } catch (error) {
      return rejectWithValue({
        message: error.message,
        moderation: error.moderation || error.data?.moderation || null,
      });
    }
  },
);

export const viewStory = createAsyncThunk(
  'stories/view',
  async (storyId, { getState, rejectWithValue }) => {
    try {
      return await storiesApi.getOne(storyId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const deleteStory = createAsyncThunk(
  'stories/delete',
  async (storyId, { getState, rejectWithValue }) => {
    try {
      return await storiesApi.remove(storyId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

function findLoadedStory(storiesState, storyId) {
  const open = storiesState.viewer?.ring?.stories?.find((story) => story.id === storyId);
  if (open) return open;
  for (const ring of storiesState.rings || []) {
    const found = ring.stories?.find((story) => story.id === storyId);
    if (found) return found;
  }
  return null;
}

export const likeStory = createAsyncThunk(
  'stories/like',
  async (storyId, { getState, rejectWithValue }) => {
    try {
      return await storiesApi.like(storyId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
  {
    condition: (storyId, { getState }) => {
      const stories = getState().stories;
      if (stories.likingIds?.includes(storyId)) return false;
      if (findLoadedStory(stories, storyId)?.likedByMe) return false;
      return true;
    },
  },
);

export const openLikedStory = createAsyncThunk(
  'stories/openLiked',
  async (storyId, { getState, dispatch, rejectWithValue }) => {
    const token = getToken(getState);
    const targetId = String(storyId);
    let rings = getState().stories.rings || [];
    try {
      const listed = await storiesApi.list(token);
      if (Array.isArray(listed?.rings)) rings = listed.rings;
    } catch {
      // Use the stories already loaded in the app.
    }

    const ring = rings.find((item) =>
      (item.stories || []).some((segment) => String(segment.id) === targetId),
    );
    if (ring) {
      const index = ring.stories.findIndex((segment) => String(segment.id) === targetId);
      dispatch(
        openStoryViewer({
          ring,
          index: index >= 0 ? index : 0,
        }),
      );
      return { storyId: targetId };
    }

    try {
      const data = await storiesApi.getOne(storyId, token);
      const story = data?.story;
      if (!story?.id) return rejectWithValue({ storyId });
      dispatch(
        openStoryViewer({
          ring: {
            authorId: story.authorId,
            author: story.author,
            hasUnseen: false,
            storyCount: 1,
            stories: [story],
          },
          index: 0,
        }),
      );
      return { storyId: story.id };
    } catch (error) {
      return rejectWithValue({ storyId, message: error.message });
    }
  },
);

export const openAuthorStory = createAsyncThunk(
  'stories/openAuthor',
  async (authorId, { getState, dispatch }) => {
    const target = String(authorId || '');
    if (!target) return { opened: false, rings: null };
    let rings = getState().stories.rings || [];
    let synced = false;
    try {
      const listed = await storiesApi.list(getToken(getState));
      if (Array.isArray(listed?.rings)) {
        rings = listed.rings;
        synced = true;
      }
    } catch {
      // Keep the stories already loaded when the list cannot be reached.
    }
    const ring = rings.find(
      (item) => String(item.authorId) === target && (item.stories || []).length > 0,
    );
    if (!ring) return { opened: false, rings: synced ? rings : null };
    const stories = ring.stories || [];
    const unseenIndex = stories.findIndex((story) => story.viewerHasViewed !== true);
    dispatch(
      openStoryViewer({
        ring,
        index: unseenIndex >= 0 ? unseenIndex : 0,
      }),
    );
    return { opened: true, rings: synced ? rings : null };
  },
);

export const loadStoryViewers = createAsyncThunk(
  'stories/viewers',
  async (storyId, { getState, rejectWithValue }) => {
    try {
      return await storiesApi.viewers(storyId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

const storiesSlice = createSlice({
  name: 'stories',
  initialState,
  reducers: {
    userProfileUpdated(state, action) {
      const user = action.payload?.user;
      if (!user?.id) return;
      const patchRing = (ring) => ({
        ...ring,
        author: withUpdatedUser(ring.author, user),
        stories: (ring.stories || []).map((story) => ({
          ...story,
          author: withUpdatedUser(story.author, user),
        })),
      });
      state.rings = state.rings.map(patchRing);
      if (state.viewer?.ring) {
        state.viewer.ring = patchRing(state.viewer.ring);
      }
      if (Array.isArray(state.viewersList)) {
        state.viewersList = state.viewersList.map((item) => ({
          ...item,
          user: withUpdatedUser(item.user, user),
        }));
      }
    },
    clearStoriesMessages(state) {
      state.error = null;
      state.info = null;
      state.deleteStatus = 'idle';
    },
    storyViewUpdated(state, action) {
      const storyId = action.payload?.storyId;
      const viewerCount = action.payload?.viewerCount;
      if (!storyId || typeof viewerCount !== 'number') return;

      patchStoryInRings(state, storyId, { viewerCount });
      patchOpenViewer(state, storyId, { viewerCount });

      const openId = state.viewer?.ring?.stories?.[state.viewer.index]?.id;
      const viewer = action.payload?.viewer;
      if (viewer?.userId && openId === storyId && Array.isArray(state.viewersList)) {
        const liked =
          viewer.liked === true ||
          (state.likedViewerIds[storyId] || []).includes(viewer.userId);
        const existing = state.viewersList.find((item) => item.userId === viewer.userId);
        if (!existing) {
          state.viewersList = [...state.viewersList, { ...viewer, liked }];
        } else if (liked && !existing.liked) {
          state.viewersList = state.viewersList.map((item) =>
            item.userId === viewer.userId ? { ...item, liked: true } : item,
          );
        }
      }
    },
    storyLiked(state, action) {
      const storyId = action.payload?.storyId;
      const userId = action.payload?.userId;
      if (!storyId || !userId || action.payload?.liked !== true) return;

      const known = state.likedViewerIds[storyId] || [];
      if (!known.includes(userId)) {
        state.likedViewerIds[storyId] = [...known, userId];
      }

      if (String(action.payload.currentUserId) === String(userId)) {
        patchStoryInRings(state, storyId, { likedByMe: true });
        patchOpenViewer(state, storyId, { likedByMe: true });
      }

      const openId = state.viewer?.ring?.stories?.[state.viewer.index]?.id;
      if (openId === storyId && Array.isArray(state.viewersList)) {
        state.viewersList = state.viewersList.map((item) =>
          item.userId === userId ? { ...item, liked: true } : item,
        );
      }
    },
    storyDeleted(state, action) {
      removeStoryFromState(state, action.payload?.storyId);
    },
    storiesAccessRevoked(state, action) {
      const otherId = String(action.payload || '');
      state.rings = state.rings.filter((ring) => String(ring.authorId) !== otherId);
      if (String(state.viewer?.ring?.authorId) === otherId) {
        state.viewer = null;
        state.viewersList = null;
        return;
      }
      if (Array.isArray(state.viewersList)) {
        state.viewersList = state.viewersList.filter(
          (viewer) => String(viewer.userId) !== otherId,
        );
      }
    },
    storyReceived(state, action) {
      const incoming = action.payload?.story;
      if (!incoming || incoming.status !== 'PUBLISHED') return;
      const currentUserId = action.payload?.currentUserId;
      const story = {
        ...incoming,
        viewerHasViewed:
          currentUserId != null &&
          String(incoming.authorId) === String(currentUserId),
      };
      const authorId = story.authorId;
      const ringIndex = state.rings.findIndex((r) => r.authorId === authorId);
      if (ringIndex === -1) {
        state.rings = [
          {
            authorId,
            author: story.author,
            hasUnseen: true,
            storyCount: 1,
            stories: [story],
          },
          ...state.rings,
        ];
        moveOwnRingFirst(state, action.payload?.currentUserId);
        return;
      }
      const ring = state.rings[ringIndex];
      if (ring.stories.some((s) => s.id === story.id)) return;
      ring.stories = [...ring.stories, story];
      ring.storyCount = ring.stories.length;
      ring.hasUnseen = true;
      moveOwnRingFirst(state, action.payload?.currentUserId);
    },
    openStoryViewer(state, action) {
      state.viewer = action.payload;
      state.viewersList = null;
    },
    closeStoryViewer(state) {
      state.viewer = null;
      state.viewersList = null;
    },
    setViewerIndex(state, action) {
      if (!state.viewer) return;
      state.viewer = { ...state.viewer, index: action.payload };
      state.viewersList = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadStories.pending, (state, action) => {
        if (action.meta.arg === 'silent') return;
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadStories.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.rings = action.payload.rings || [];
      })
      .addCase(loadStories.rejected, (state, action) => {
        if (action.meta.arg === 'silent' && state.rings.length > 0) return;
        state.status = 'failed';
        state.error = action.payload || 'Failed to load stories';
      })
      .addCase(openAuthorStory.fulfilled, (state, action) => {
        if (!Array.isArray(action.payload?.rings)) return;
        state.status = 'succeeded';
        state.rings = action.payload.rings;
      })
      .addCase(createStory.pending, (state) => {
        state.createStatus = 'loading';
      })
      .addCase(createStory.fulfilled, (state, action) => {
        state.createStatus = 'succeeded';
        state.error = null;
        state.info = action.payload.message;
        const story = action.payload.story;
        if (story?.status === 'PUBLISHED') {
          const authorId = story.authorId;
          const ringIndex = state.rings.findIndex((r) => r.authorId === authorId);
          if (ringIndex === -1) {
            state.rings = [
              {
                authorId,
                author: story.author,
                hasUnseen: false,
                storyCount: 1,
                stories: [story],
              },
              ...state.rings,
            ];
          } else {
            const ring = state.rings[ringIndex];
            if (!ring.stories.some((s) => s.id === story.id)) {
              ring.stories = [...ring.stories, story];
              ring.storyCount = ring.stories.length;
            }
            moveOwnRingFirst(state, authorId);
          }
        }
      })
      .addCase(createStory.rejected, (state, action) => {
        state.createStatus = 'failed';
        state.error =
          action.payload?.message || action.payload || 'Failed to create story';
      })
      .addCase(viewStory.pending, (state, action) => {
        markRingStoryViewed(state, action.meta.arg);
      })
      .addCase(viewStory.fulfilled, (state, action) => {
        const story = action.payload.story;
        if (!story) return;
        const key = storyKey(story);
        state.rings = state.rings.map((ring) => {
          let touched = false;
          const stories = ring.stories.map((item) => {
            if (storyKey(item) !== key) return item;
            touched = true;
            return {
              ...item,
              ...story,
              id: item.id ?? story.id,
              viewerHasViewed: true,
              likedByMe: Boolean(item.likedByMe || story.likedByMe),
            };
          });
          if (!touched) return ring;
          return {
            ...ring,
            stories,
            hasUnseen: stories.some((item) => item.viewerHasViewed !== true),
          };
        });
        const openStory = state.viewer?.ring?.stories?.find(
          (item) => storyKey(item) === key,
        );
        patchOpenViewer(state, story.id, {
          ...story,
          viewerHasViewed: true,
          likedByMe: Boolean(openStory?.likedByMe || story.likedByMe),
        });
      })
      .addCase(viewStory.rejected, (state, action) => {
        revertOptimisticRingView(state, action.meta.arg);
      })
      .addCase(deleteStory.pending, (state) => {
        state.deleteStatus = 'loading';
        state.error = null;
      })
      .addCase(deleteStory.fulfilled, (state, action) => {
        state.deleteStatus = 'succeeded';
        state.error = null;
        removeStoryFromState(state, action.payload?.storyId);
      })
      .addCase(deleteStory.rejected, (state, action) => {
        state.deleteStatus = 'failed';
        state.error = action.payload || 'Failed to delete story';
      })
      .addCase(likeStory.pending, (state, action) => {
        const storyId = action.meta.arg;
        if (!state.likingIds.includes(storyId)) state.likingIds.push(storyId);
        patchStoryInRings(state, storyId, { likedByMe: true });
        patchOpenViewer(state, storyId, { likedByMe: true });
      })
      .addCase(likeStory.fulfilled, (state, action) => {
        const storyId = action.meta.arg;
        state.likingIds = state.likingIds.filter((id) => id !== storyId);
        const story = action.payload?.story;
        if (!story?.id) return;
        patchStoryInRings(state, story.id, { likedByMe: true });
        patchOpenViewer(state, story.id, { likedByMe: true });
      })
      .addCase(likeStory.rejected, (state, action) => {
        const storyId = action.meta.arg;
        state.likingIds = state.likingIds.filter((id) => id !== storyId);
        patchStoryInRings(state, storyId, { likedByMe: false });
        patchOpenViewer(state, storyId, { likedByMe: false });
      })
      .addCase(loadStoryViewers.fulfilled, (state, action) => {
        state.viewersList = action.payload.viewers || [];
      })
      .addCase(loadStoryViewers.rejected, (state, action) => {
        state.error = action.payload || 'Failed to load viewers';
      });
  },
});

export const {
  userProfileUpdated: storiesUserUpdated,
  clearStoriesMessages,
  storyViewUpdated,
  storyLiked,
  storyDeleted,
  storiesAccessRevoked,
  storyReceived,
  openStoryViewer,
  closeStoryViewer,
  setViewerIndex,
} = storiesSlice.actions;

export default storiesSlice.reducer;
