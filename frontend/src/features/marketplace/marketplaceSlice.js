import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { marketplaceApi } from '../../services/api';
import { withFreshToken } from './freshToken';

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
  live: null,
  filters: {
    category: '',
    q: '',
    location: '',
    sort: 'newest',
  },
};

function getToken(getState) {
  return getState().auth.accessToken;
}

// Live updates can trigger these reloads after the access token has expired.
function withAuth(getState, dispatch, call) {
  const { accessToken, refreshToken } = getState().auth;
  return withFreshToken(call, { accessToken, refreshToken, dispatch });
}

export const loadMarketplaceAds = createAsyncThunk(
  'marketplace/loadAds',
  async (arg, { getState, dispatch, rejectWithValue }) => {
    try {
      const { filters, page, limit } = getState().marketplace;
      if (filters.q?.trim()) {
        return await withAuth(getState, dispatch, (token) => marketplaceApi.searchAds(
          {
            q: filters.q,
            category: filters.category || undefined,
            location: filters.location || undefined,
            sort: filters.sort || 'newest',
            page,
            limit,
          },
          token,
        ));
      }
      return await withAuth(getState, dispatch, (token) => marketplaceApi.listAds(
        {
          category: filters.category || undefined,
          location: filters.location || undefined,
          sort: filters.sort || 'newest',
          page,
          limit,
        },
        token,
      ));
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
  async (externalId, { getState, dispatch, rejectWithValue }) => {
    try {
      return await withAuth(getState, dispatch, (token) => marketplaceApi.getAd(externalId, token));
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
    marketplaceLive(state, action) {
      state.live = action.payload;
      if (action.payload?.type === 'listing_removed') {
        const listingId = action.payload.listingId;
        const before = state.ads.length;
        state.ads = state.ads.filter((ad) => ad.externalId !== listingId);
        if (state.ads.length !== before) state.total = Math.max(0, state.total - 1);
        if (state.selectedAd?.externalId === listingId) {
          state.selectedAd = null;
          state.detailStatus = 'idle';
        }
      }
      if (action.payload?.type === 'listing' && action.payload.ad) {
        const ad = {
          ...action.payload.ad,
          isOwner: action.payload.ad.sellerId === action.payload.currentUserId,
        };
        const city = (state.filters.location || '').trim().toLowerCase();
        const category = (state.filters.category || '').trim().toLowerCase();
        const q = (state.filters.q || '').trim().toLowerCase();
        const matchesCity = !city || String(ad.location || '').trim().toLowerCase() === city;
        const matchesCategory = !category || String(ad.category || '').trim().toLowerCase() === category;
        const haystack = `${ad.title || ''} ${ad.description || ''} ${ad.subcategory || ''}`.toLowerCase();
        const matchesQuery = !q || haystack.includes(q);
        const visible = ad.status === 'available' && matchesCity && matchesCategory && matchesQuery;
        const index = state.ads.findIndex((item) => item.externalId === ad.externalId);
        if (!visible) {
          if (index >= 0) {
            state.ads.splice(index, 1);
            state.total = Math.max(0, state.total - 1);
          }
        } else if (index >= 0) {
          state.ads[index] = ad;
        } else if ((state.page || 1) === 1) {
          state.ads.unshift(ad);
          if (state.limit && state.ads.length > state.limit) state.ads.pop();
          state.total += 1;
          state.hasMore = state.total > state.limit;
        }
        if (state.selectedAd?.externalId === ad.externalId) {
          state.selectedAd = ad;
        }
      }
      if (action.payload?.type === 'review') {
        const { listingId, sellerId, sellerRating, reviewCount } = action.payload;
        const patch = (ad) => {
          if (!ad) return ad;
          const sameListing = listingId && ad.externalId === listingId;
          const sameSeller = sellerId && ad.sellerId === sellerId;
          if (!sameListing && !sameSeller) return ad;
          return {
            ...ad,
            ...(sellerRating != null ? { sellerRating } : {}),
            ...(reviewCount != null ? { reviewCount } : {}),
          };
        };
        state.ads = state.ads.map(patch);
        if (state.selectedAd) state.selectedAd = patch(state.selectedAd);
      }
      if (action.payload?.type !== 'view') return;
      const { listingId, viewCount } = action.payload;
      state.ads = state.ads.map((ad) =>
        ad.externalId === listingId ? { ...ad, viewCount } : ad,
      );
      if (state.selectedAd?.externalId === listingId) {
        state.selectedAd = { ...state.selectedAd, viewCount };
      }
    },
    resetMarketplaceState() {
      return initialState;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadMarketplaceAds.pending, (state, action) => {
        if (action.meta.arg?.silent) return;
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadMarketplaceAds.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.error = null;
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
        if (action.meta.arg?.silent) return;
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
  marketplaceLive,
  resetMarketplaceState,
} = marketplaceSlice.actions;

export default marketplaceSlice.reducer;
