import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  MARKETPLACE_CACHE_TTL_MS,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_DEFAULT_PAGE_SIZE,
  MARKETPLACE_DEMO_DEFAULT_INTERESTS,
  MARKETPLACE_DEMO_DEFAULT_LOCATION,
  MARKETPLACE_EXTERNAL_DISCLAIMER,
  MARKETPLACE_MAX_PAGE_SIZE,
  MARKETPLACE_PROVIDER_TOKEN,
} from '../../common/constants/marketplace.constants';
import { UsersService } from '../users/users.service';
import { MarketplaceRateLimiter } from './marketplace-rate-limiter';
import type {
  FetchAdsInput,
  MarketplaceAd,
  MarketplaceAdsPage,
  MarketplaceProvider,
  MarketplaceTrendingCategory,
} from './providers/marketplace-provider.types';
import {
  MarketplaceCache,
  MarketplaceCacheDocument,
} from './schemas/marketplace-cache.schema';

export type BrowseAdsQuery = {
  category?: string;
  location?: string;
  page?: number;
  limit?: number;
};

export type SearchAdsQuery = BrowseAdsQuery & { q?: string };

@Injectable()
export class MarketplaceService {
  constructor(
    @InjectModel(MarketplaceCache.name)
    private readonly cacheModel: Model<MarketplaceCacheDocument>,
    @Inject(MARKETPLACE_PROVIDER_TOKEN)
    private readonly provider: MarketplaceProvider,
    private readonly usersService: UsersService,
    private readonly rateLimiter: MarketplaceRateLimiter,
  ) {}

  async browseAds(userId: string, query: BrowseAdsQuery) {
    const ctx = await this.resolvePersonalization(userId, query.location);
    const page = this.normalizePage(query.page);
    const limit = this.normalizeLimit(query.limit);
    const category = (query.category || '').trim();

    const result = await this.fetchWithCache(userId, {
      category,
      query: '',
      location: ctx.effectiveLocation,
      page,
      limit,
    });

    return this.applyInterestFilter(result, ctx, {
      category,
      query: '',
      location: ctx.effectiveLocation,
      page,
      limit,
    }, userId);
  }

  async searchAds(userId: string, query: SearchAdsQuery) {
    const ctx = await this.resolvePersonalization(userId, query.location);
    const page = this.normalizePage(query.page);
    const limit = this.normalizeLimit(query.limit);
    const q = (query.q || '').trim();
    const category = (query.category || '').trim();

    if (!q) {
      return {
        ...this.emptyPage(page, limit),
        message: 'No ads found for your search. Try a different keyword.',
        suggestions: await this.getTrendingCategoriesSafe(userId),
        fromCache: false,
        widened: false,
        personalization: ctx.meta,
        disclaimer: MARKETPLACE_EXTERNAL_DISCLAIMER,
        categories: [...MARKETPLACE_CATEGORIES],
      };
    }

    const result = await this.fetchWithCache(userId, {
      category,
      query: q,
      location: ctx.effectiveLocation,
      page,
      limit,
    });

    if (result.page.total === 0) {
      return {
        ...result.page,
        message: 'No ads found for your search. Try a different keyword.',
        suggestions: await this.getTrendingCategoriesSafe(userId),
        fromCache: result.fromCache,
        unavailable: result.unavailable,
        widened: false,
        personalization: ctx.meta,
        disclaimer: MARKETPLACE_EXTERNAL_DISCLAIMER,
        categories: [...MARKETPLACE_CATEGORIES],
      };
    }

    return {
      ...result.page,
      fromCache: result.fromCache,
      unavailable: result.unavailable,
      widened: false,
      personalization: ctx.meta,
      disclaimer: MARKETPLACE_EXTERNAL_DISCLAIMER,
      categories: [...MARKETPLACE_CATEGORIES],
      message: result.unavailable
        ? 'Marketplace is currently unavailable. Showing last available listings.'
        : undefined,
    };
  }

  async getTrending(userId: string) {
    this.rateLimiter.assertAllowed(userId);
    const cacheKey = this.buildCacheKey('__trending__', '', '');
    const cached = await this.readCache(cacheKey);
    if (cached) {
      const categories = (cached.adsData as { categories?: MarketplaceTrendingCategory[] })
        .categories;
      return {
        categories: categories || [],
        fromCache: true,
        unavailable: false,
      };
    }

    try {
      const categories = await this.provider.fetchTrending();
      await this.writeCache(cacheKey, '__trending__', '', '', { categories });
      return { categories, fromCache: false, unavailable: false };
    } catch {
      return {
        categories: [] as MarketplaceTrendingCategory[],
        fromCache: false,
        unavailable: true,
        message:
          'Marketplace is temporarily unavailable. Please try again later.',
      };
    }
  }

  async getAdDetail(userId: string, externalId: string) {
    this.rateLimiter.assertAllowed(userId);
    try {
      const ad = await this.provider.fetchAdById(externalId);
      if (!ad) {
        throw new NotFoundException('This ad is no longer available.');
      }
      return {
        ad,
        disclaimer: MARKETPLACE_EXTERNAL_DISCLAIMER,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      // Try any cache pages for this id
      const cachedAd = await this.findAdInCache(externalId);
      if (cachedAd) {
        return {
          ad: cachedAd,
          disclaimer: MARKETPLACE_EXTERNAL_DISCLAIMER,
          fromCache: true,
          message:
            'Marketplace is currently unavailable. Showing last available listings.',
        };
      }
      throw new ServiceUnavailableException(
        'Marketplace is temporarily unavailable. Please try again later.',
      );
    }
  }

  private async applyInterestFilter(
    result: {
      page: MarketplaceAdsPage;
      fromCache: boolean;
      unavailable: boolean;
    },
    ctx: Awaited<ReturnType<MarketplaceService['resolvePersonalization']>>,
    baseInput: FetchAdsInput,
    userId: string,
  ) {
    let fromCache = result.fromCache;
    let unavailable = result.unavailable;
    let ads = result.page.ads;
    let widened = false;
    let message: string | undefined;
    let page = result.page.page;
    let limit = result.page.limit;
    let total = result.page.total;
    let hasMore = result.page.hasMore;

    if (ctx.interests.length > 0 && !baseInput.category) {
      const interestSet = new Set(ctx.interests.map((i) => i.toLowerCase()));
      const matched = ads.filter(
        (a) =>
          interestSet.has(a.category.toLowerCase()) ||
          a.tags.some((t) => interestSet.has(t.toLowerCase())),
      );
      if (matched.length > 0) {
        ads = matched;
        total = matched.length;
        hasMore = false;
      }
    }

    // UC-7.E2: no location/interest matches → widen without location
    if (ads.length === 0 && baseInput.location) {
      const widenedResult = await this.fetchWithCache(userId, {
        ...baseInput,
        location: '',
      });
      ads = widenedResult.page.ads;
      page = widenedResult.page.page;
      limit = widenedResult.page.limit;
      total = widenedResult.page.total;
      hasMore = widenedResult.page.hasMore;
      fromCache = widenedResult.fromCache;
      unavailable = widenedResult.unavailable;
      widened = true;
      message = 'No nearby ads found. Showing all available listings.';
    }

    if (unavailable) {
      message =
        ads.length > 0
          ? 'Marketplace is currently unavailable. Showing last available listings.'
          : 'Marketplace is temporarily unavailable. Please try again later.';
    }

    return {
      ads,
      page,
      limit,
      total,
      hasMore,
      fromCache,
      unavailable,
      widened,
      personalization: ctx.meta,
      disclaimer: MARKETPLACE_EXTERNAL_DISCLAIMER,
      categories: [...MARKETPLACE_CATEGORIES],
      message,
    };
  }

  private async fetchWithCache(
    userId: string,
    input: FetchAdsInput,
  ): Promise<{
    page: MarketplaceAdsPage;
    fromCache: boolean;
    unavailable: boolean;
  }> {
    const cacheKey = this.buildCacheKey(
      input.category || '',
      input.query || '',
      input.location || '',
    );
    const cached = await this.readCache(cacheKey);
    if (cached) {
      const stored = cached.adsData as MarketplaceAdsPage & {
        allAds?: MarketplaceAd[];
      };
      const allAds = stored.allAds || stored.ads || [];
      return {
        page: this.paginate(allAds, input.page, input.limit),
        fromCache: true,
        unavailable: false,
      };
    }

    this.rateLimiter.assertAllowed(userId);

    try {
      // Fetch a large page once, cache full filtered set, then paginate locally.
      const upstream = await this.provider.fetchAds({
        ...input,
        page: 1,
        limit: MARKETPLACE_MAX_PAGE_SIZE,
      });
      await this.writeCache(cacheKey, input.category || '', input.query || '', input.location || '', {
        allAds: upstream.ads,
        total: upstream.total,
      });
      return {
        page: this.paginate(upstream.ads, input.page, input.limit),
        fromCache: false,
        unavailable: false,
      };
    } catch {
      // UC-7.E1: try any non-expired cache for category without location/query
      const fallback = await this.readCache(
        this.buildCacheKey(input.category || '', '', ''),
      );
      if (fallback) {
        const stored = fallback.adsData as { allAds?: MarketplaceAd[] };
        const allAds = stored.allAds || [];
        return {
          page: this.paginate(allAds, input.page, input.limit),
          fromCache: true,
          unavailable: true,
        };
      }
      return {
        page: this.emptyPage(input.page, input.limit),
        fromCache: false,
        unavailable: true,
      };
    }
  }

  private async resolvePersonalization(
    userId: string,
    clientLocation?: string,
  ) {
    const user = await this.usersService.findById(userId);
    const profileLocation = (user?.location || '').trim();
    const profileInterests = (user?.interests || [])
      .map((i) => i.trim())
      .filter(Boolean);

    // D5=C: client location override (picker) does not persist to User
    const clientLoc = (clientLocation || '').trim();

    // D4=B: demo defaults when profile empty and no client override
    const usedDemoLocation =
      !clientLoc && !profileLocation;
    const usedDemoInterests = profileInterests.length === 0;

    const effectiveLocation =
      clientLoc ||
      profileLocation ||
      MARKETPLACE_DEMO_DEFAULT_LOCATION;

    const interests = usedDemoInterests
      ? [...MARKETPLACE_DEMO_DEFAULT_INTERESTS]
      : profileInterests;

    return {
      effectiveLocation,
      interests,
      meta: {
        location: effectiveLocation,
        interests,
        locationSource: clientLoc
          ? 'client'
          : profileLocation
            ? 'profile'
            : 'demo_default',
        interestsSource: usedDemoInterests ? 'demo_default' : 'profile',
        usedDemoLocation,
        usedDemoInterests,
      },
    };
  }

  private async getTrendingCategoriesSafe(userId: string) {
    try {
      const trending = await this.getTrending(userId);
      return trending.categories || [];
    } catch {
      return [];
    }
  }

  private buildCacheKey(category: string, query: string, location: string) {
    return [
      (category || '*').toLowerCase(),
      (query || '*').toLowerCase(),
      (location || '*').toLowerCase(),
    ].join('|');
  }

  private async readCache(cacheKey: string) {
    const doc = await this.cacheModel.findOne({ cacheKey }).exec();
    if (!doc) return null;
    if (doc.expiresAt.getTime() <= Date.now()) {
      await this.cacheModel.deleteOne({ _id: doc._id }).exec();
      return null;
    }
    return doc;
  }

  private async writeCache(
    cacheKey: string,
    category: string,
    query: string,
    location: string,
    adsData: Record<string, unknown>,
  ) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + MARKETPLACE_CACHE_TTL_MS);
    await this.cacheModel
      .findOneAndUpdate(
        { cacheKey },
        {
          cacheKey,
          category: category || '*',
          query: query || '',
          location: location || '',
          adsData,
          fetchedAt: now,
          expiresAt,
        },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
  }

  private async findAdInCache(externalId: string) {
    const docs = await this.cacheModel.find().limit(50).exec();
    for (const doc of docs) {
      const allAds =
        ((doc.adsData as { allAds?: MarketplaceAd[] }).allAds as
          | MarketplaceAd[]
          | undefined) || [];
      const found = allAds.find((a) => a.externalId === externalId);
      if (found) return found;
    }
    return null;
  }

  private paginate(
    ads: MarketplaceAd[],
    page: number,
    limit: number,
  ): MarketplaceAdsPage {
    const total = ads.length;
    const start = (page - 1) * limit;
    const slice = ads.slice(start, start + limit);
    return {
      ads: slice,
      page,
      limit,
      total,
      hasMore: start + slice.length < total,
    };
  }

  private emptyPage(page: number, limit: number): MarketplaceAdsPage {
    return { ads: [], page, limit, total: 0, hasMore: false };
  }

  private normalizePage(page?: number) {
    const n = Number(page);
    if (!Number.isFinite(n) || n < 1) return 1;
    return Math.floor(n);
  }

  private normalizeLimit(limit?: number) {
    const n = Number(limit);
    if (!Number.isFinite(n) || n < 1) return MARKETPLACE_DEFAULT_PAGE_SIZE;
    return Math.min(Math.floor(n), MARKETPLACE_MAX_PAGE_SIZE);
  }
}
