import { MarketplaceController } from './marketplace.controller';

describe('MarketplaceController location filter', () => {
  const userId = 'buyer-1';
  let marketplaceService: { browseAds: jest.Mock; searchAds: jest.Mock };
  let listingsService: { findPublic: jest.Mock; combine: jest.Mock };
  let controller: MarketplaceController;

  const external = {
    ads: [
      { externalId: 'lahore-1', location: 'Lahore' },
      { externalId: 'abbottabad-1', location: 'Abbottabad' },
    ],
    widened: true,
    message: 'No nearby ads found. Showing all available listings.',
    personalization: { location: 'Lahore', interests: ['Electronics'] },
    page: 1,
    limit: 50,
  };

  beforeEach(() => {
    marketplaceService = {
      browseAds: jest.fn().mockResolvedValue(external),
      searchAds: jest.fn().mockResolvedValue(external),
    };
    listingsService = {
      findPublic: jest.fn().mockImplementation(async (input) => {
        if (input.location === 'Abbottabad') {
          return [{ externalId: 'local-abbottabad', location: 'Abbottabad', category: 'Fashion' }];
        }
        if (!input.location) {
          return [{ externalId: 'local-any', location: 'Karachi' }];
        }
        return [];
      }),
      combine: jest.fn().mockImplementation((local, scoped) => ({
        ads: [...local, ...(scoped.ads || [])],
        widened: scoped.widened,
        message: scoped.message,
      })),
    };
    controller = new MarketplaceController(
      marketplaceService as never,
      listingsService as never,
      { assertAllowed: jest.fn() } as never,
    );
  });

  it('keeps a selected city exact across category and does not widen', async () => {
    const result = await controller.browse(
      { user: { userId } },
      'Fashion',
      'Abbottabad',
      '2',
      '12',
      'newest',
    );

    expect(listingsService.findPublic).toHaveBeenCalledTimes(1);
    expect(listingsService.findPublic).toHaveBeenCalledWith({
      category: 'Fashion',
      location: 'Abbottabad',
      q: undefined,
      interests: [],
    });
    expect(result.ads.map((ad: { location: string }) => ad.location)).toEqual([
      'Abbottabad',
      'Abbottabad',
    ]);
    expect(result.widened).toBe(false);
    expect(result.message).toBeUndefined();
    expect(listingsService.combine).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ widened: false }),
      { page: 2, limit: 12, sort: 'newest' },
    );
  });

  it('restores personalized results when the city filter is cleared', async () => {
    listingsService.findPublic.mockResolvedValueOnce([]);
    await controller.browse({ user: { userId } }, undefined, '', '1', '12', 'newest');
    expect(listingsService.findPublic).toHaveBeenNthCalledWith(1, {
      category: undefined,
      location: 'Lahore',
      q: undefined,
      interests: ['Electronics'],
    });
    expect(listingsService.findPublic).toHaveBeenNthCalledWith(2, {
      category: undefined,
      location: '',
      q: undefined,
      interests: ['Electronics'],
    });
  });

  it('applies the city together with search', async () => {
    await controller.search(
      { user: { userId } },
      'phone',
      'Electronics',
      'Abbottabad',
      '1',
      '12',
      'price_asc',
    );
    expect(listingsService.findPublic).toHaveBeenCalledWith({
      category: 'Electronics',
      location: 'Abbottabad',
      q: 'phone',
      interests: [],
    });
  });
});
