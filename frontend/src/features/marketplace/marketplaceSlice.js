import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { marketplaceApi } from '../../services/api';

const initialState = {
  ads: [],
  categories: [],
  trending: [],
  selectedAd: null,
  status: 'idle',
  detailStatus: 'idle',
  error: null,
  message: null,
  page: 1,
  limit: 12,
  total: 0,
  hasMore: false,
  fromCache: false,
  widened: false,
  personalization: null,
  disclaimer: '',
  filters: {
    category: '',
    q: '',
    location: '',
  },
};

function getToken(getState) {
  return getState().auth.accessToken;
}

export const loadMarketplaceAds = createAsyncThunk(
  'marketplace/loadAds',
  async (_, { getState, rejectWithValue }) => {
    try {
      const { filters, page, limit } = getState().marketplace;
      if (filters.q?.trim()) {
        return await marketplaceApi.searchAds(
          {
            q: filters.q,
            category: filters.category || undefined,
            location: filters.location || undefined,
            page,
            limit,
          },
          getToken(getState),
        );
      }
      return await marketplaceApi.listAds(
        {
          category: filters.category || undefined,
          location: filters.location || undefined,
          page,
          limit,
        },
        getToken(getState),
      );
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadTrending = createAsyncThunk(
  'marketplace/loadTrending',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await marketplaceApi.trending(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadAdDetail = createAsyncThunk(
  'marketplace/loadDetail',
  async (externalId, { getState, rejectWithValue }) => {
    try {
      return await marketplaceApi.getAd(externalId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

const marketplaceSlice = createSlice({
  name: 'marketplace',
  initialState,
  reducers: {
    setMarketplaceFilters(state, action) {
      state.filters = { ...state.filters, ...action.payload };
      state.page = 1;
    },
    setMarketplacePage(state, action) {
      state.page = action.payload;
    },
    clearSelectedAd(state) {
      state.selectedAd = null;
      state.detailStatus = 'idle';
    },
    clearMarketplaceMessage(state) {
      state.error = null;
      state.message = null;
    },
    resetMarketplaceState() {
      return initialState;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadMarketplaceAds.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadMarketplaceAds.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.ads = action.payload.ads || [];
        state.categories = action.payload.categories || state.categories;
        state.page = action.payload.page || 1;
        state.limit = action.payload.limit || state.limit;
        state.total = action.payload.total || 0;
        state.hasMore = !!action.payload.hasMore;
        state.fromCache = !!action.payload.fromCache;
        state.widened = !!action.payload.widened;
        state.personalization = action.payload.personalization || null;
        state.disclaimer = action.payload.disclaimer || '';
        state.message = action.payload.message || null;
      })
      .addCase(loadMarketplaceAds.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load marketplace ads';
      })
      .addCase(loadTrending.fulfilled, (state, action) => {
        state.trending = action.payload.categories || [];
      })
      .addCase(loadAdDetail.pending, (state) => {
        state.detailStatus = 'loading';
      })
      .addCase(loadAdDetail.fulfilled, (state, action) => {
        state.detailStatus = 'succeeded';
        state.selectedAd = action.payload.ad;
        if (action.payload.disclaimer) {
          state.disclaimer = action.payload.disclaimer;
        }
        if (action.payload.message) {
          state.message = action.payload.message;
        }
      })
      .addCase(loadAdDetail.rejected, (state, action) => {
        state.detailStatus = 'failed';
        state.error = action.payload || 'This ad is no longer available.';
        state.selectedAd = null;
      });
  },
});

export const {
  setMarketplaceFilters,
  setMarketplacePage,
  clearSelectedAd,
  clearMarketplaceMessage,
  resetMarketplaceState,
} = marketplaceSlice.actions;

export default marketplaceSlice.reducer;
