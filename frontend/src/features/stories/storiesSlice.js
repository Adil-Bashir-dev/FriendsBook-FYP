import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { storiesApi } from '../../services/api';

const initialState = {
  rings: [],
  status: 'idle',
  createStatus: 'idle',
  error: null,
  info: null,
  viewer: null,
  viewersList: null,
};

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
  async (file, { getState, rejectWithValue }) => {
    try {
      return await storiesApi.create(file, getToken(getState));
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
    clearStoriesMessages(state) {
      state.error = null;
      state.info = null;
    },
    storyReceived(state, action) {
      const story = action.payload?.story;
      if (!story || story.status !== 'PUBLISHED') return;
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
        return;
      }
      const ring = state.rings[ringIndex];
      if (ring.stories.some((s) => s.id === story.id)) return;
      ring.stories = [...ring.stories, story];
      ring.storyCount = ring.stories.length;
      ring.hasUnseen = true;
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
      .addCase(loadStories.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadStories.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.rings = action.payload.rings || [];
      })
      .addCase(loadStories.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load stories';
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
          }
        }
      })
      .addCase(createStory.rejected, (state, action) => {
        state.createStatus = 'failed';
        state.error =
          action.payload?.message || action.payload || 'Failed to create story';
      })
      .addCase(viewStory.fulfilled, (state, action) => {
        const story = action.payload.story;
        if (!story) return;
        state.rings = state.rings.map((ring) => {
          if (ring.authorId !== story.authorId) return ring;
          const stories = ring.stories.map((s) =>
            s.id === story.id ? { ...s, ...story, viewerHasViewed: true } : s,
          );
          return {
            ...ring,
            stories,
            hasUnseen: stories.some((s) => !s.viewerHasViewed),
          };
        });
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
  clearStoriesMessages,
  storyReceived,
  openStoryViewer,
  closeStoryViewer,
  setViewerIndex,
} = storiesSlice.actions;

export default storiesSlice.reducer;
