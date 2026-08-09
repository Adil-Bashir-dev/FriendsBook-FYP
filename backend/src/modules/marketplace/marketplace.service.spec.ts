import { NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { MARKETPLACE_PROVIDER_TOKEN } from '../../common/constants/marketplace.constants';
import { UsersService } from '../users/users.service';
import { MarketplaceRateLimiter } from './marketplace-rate-limiter';
import { MarketplaceService } from './marketplace.service';
import { MarketplaceCache } from './schemas/marketplace-cache.schema';

describe('MarketplaceService', () => {
  let service: MarketplaceService;
  const userId = new Types.ObjectId().toString();

  let cacheModel: {
    findOne: jest.Mock;
    findOneAndUpdate: jest.Mock;
    deleteOne: jest.Mock;
    find: jest.Mock;
  };
  let provider: {
    name: string;
    fetchAds: jest.Mock;
    fetchAdById: jest.Mock;
    fetchTrending: jest.Mock;
  };
  let usersService: { findById: jest.Mock };
  let rateLimiter: { assertAllowed: jest.Mock };

  const sampleAds = [
    {
      externalId: 'a1',
      title: 'Phone',
      description: 'Nice phone',
      price: 1000,
      currency: 'PKR',
      category: 'Electronics',
      location: 'Lahore',
      sellerName: 'Seller',
      sellerRating: 4.5,
      imageUrl: 'https://example.com/1.png',
      externalUrl: 'https://example.com/ads/a1',
      condition: 'Used',
      createdAt: new Date().toISOString(),
      tags: ['electronics', 'phone'],
    },
    {
      externalId: 'a2',
      title: 'Bike',
      description: 'City bike',
      price: 2000,
      currency: 'PKR',
      category: 'Vehicles',
      location: 'Karachi',
      sellerName: 'Seller2',
      sellerRating: 4.1,
      imageUrl: 'https://example.com/2.png',
      externalUrl: 'https://example.com/ads/a2',
      condition: 'Used',
      createdAt: new Date().toISOString(),
      tags: ['vehicles', 'bike'],
    },
  ];

  beforeEach(async () => {
    cacheModel = {
      findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({}),
      }),
      deleteOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      find: jest.fn().mockReturnValue({
        limit: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      }),
    };
    provider = {
      name: 'mock',
      fetchAds: jest.fn().mockResolvedValue({
        ads: sampleAds,
        page: 1,
        limit: 50,
        total: sampleAds.length,
        hasMore: false,
      }),
      fetchAdById: jest.fn().mockResolvedValue(sampleAds[0]),
      fetchTrending: jest.fn().mockResolvedValue([
        { category: 'Electronics', adCount: 1, trendPercent: 20 },
      ]),
    };
    usersService = {
      findById: jest.fn().mockResolvedValue({
        location: '',
        interests: [],
      }),
    };
    rateLimiter = { assertAllowed: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MarketplaceService,
        { provide: getModelToken(MarketplaceCache.name), useValue: cacheModel },
        { provide: MARKETPLACE_PROVIDER_TOKEN, useValue: provider },
        { provide: UsersService, useValue: usersService },
        { provide: MarketplaceRateLimiter, useValue: rateLimiter },
      ],
    }).compile();

    service = module.get(MarketplaceService);
  });

  it('browses ads with demo defaults when profile empty', async () => {
    const result = await service.browseAds(userId, {});
    expect(rateLimiter.assertAllowed).toHaveBeenCalled();
    expect(provider.fetchAds).toHaveBeenCalled();
    expect(result.ads.length).toBeGreaterThan(0);
    expect(result.personalization.locationSource).toBe('demo_default');
    expect(result.disclaimer).toBeTruthy();
  });

  it('uses client location override without requiring profile', async () => {
    provider.fetchAds.mockResolvedValueOnce({
      ads: [],
      page: 1,
      limit: 50,
      total: 0,
      hasMore: false,
    });
    provider.fetchAds.mockResolvedValueOnce({
      ads: sampleAds,
      page: 1,
      limit: 50,
      total: sampleAds.length,
      hasMore: false,
    });

    const result = await service.browseAds(userId, {
      location: 'UnknownCity',
    });
    expect(result.widened).toBe(true);
    expect(result.message).toMatch(/No nearby ads/);
    expect(result.personalization.locationSource).toBe('client');
  });

  it('searches by keyword and returns empty message', async () => {
    provider.fetchAds.mockResolvedValueOnce({
      ads: [],
      page: 1,
      limit: 50,
      total: 0,
      hasMore: false,
    });
    const result = await service.searchAds(userId, { q: 'zzzz-no-match' });
    expect(result.total).toBe(0);
    expect(result.message).toMatch(/No ads found/);
  });

  it('returns trending categories', async () => {
    const result = await service.getTrending(userId);
    expect(result.categories[0].category).toBe('Electronics');
  });

  it('returns ad detail', async () => {
    const result = await service.getAdDetail(userId, 'a1');
    expect(result.ad.externalId).toBe('a1');
  });

  it('throws when ad missing', async () => {
    provider.fetchAdById.mockResolvedValueOnce(null);
    await expect(service.getAdDetail(userId, 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('serves from cache on provider failure', async () => {
    cacheModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        cacheKey: 'electronics|*|lahore',
        expiresAt: new Date(Date.now() + 60_000),
        adsData: { allAds: sampleAds, total: sampleAds.length },
      }),
    });
    const result = await service.browseAds(userId, { category: 'Electronics' });
    expect(result.fromCache).toBe(true);
    expect(provider.fetchAds).not.toHaveBeenCalled();
  });
});
