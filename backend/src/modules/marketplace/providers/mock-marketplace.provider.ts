import { Injectable } from '@nestjs/common';
import { MARKETPLACE_CATEGORIES } from '../../../common/constants/marketplace.constants';
import {
  FetchAdsInput,
  MarketplaceAd,
  MarketplaceAdsPage,
  MarketplaceProvider,
  MarketplaceTrendingCategory,
} from './marketplace-provider.types';

/**
 * D1=D: in-app mock catalog for FYP demos. Swappable via MARKETPLACE_PROVIDER.
 */
@Injectable()
export class MockMarketplaceProvider implements MarketplaceProvider {
  readonly name = 'mock';

  private readonly catalog: MarketplaceAd[] = [
    this.ad({
      id: 'mock-el-1',
      title: 'iPhone 13 128GB',
      description: 'Lightly used iPhone 13 with charger. Battery health 89%.',
      price: 145000,
      category: 'Electronics',
      location: 'Lahore',
      seller: 'TechHub PK',
      rating: 4.6,
      tags: ['phone', 'apple', 'electronics'],
    }),
    this.ad({
      id: 'mock-el-2',
      title: 'Samsung Galaxy Buds2',
      description: 'Wireless earbuds, original box, 3 months warranty left.',
      price: 18000,
      category: 'Electronics',
      location: 'Karachi',
      seller: 'Gadget Lane',
      rating: 4.3,
      tags: ['earbuds', 'samsung', 'electronics'],
    }),
    this.ad({
      id: 'mock-el-3',
      title: 'Dell Latitude Laptop',
      description: 'i5 11th gen, 16GB RAM, 512GB SSD. Ideal for students.',
      price: 95000,
      category: 'Electronics',
      location: 'Islamabad',
      seller: 'Office Gear',
      rating: 4.4,
      tags: ['laptop', 'dell', 'electronics'],
    }),
    this.ad({
      id: 'mock-vh-1',
      title: 'Honda Civic 2018',
      description: 'Well maintained civic, genuine meter, full options.',
      price: 4200000,
      category: 'Vehicles',
      location: 'Lahore',
      seller: 'AutoTrust',
      rating: 4.7,
      tags: ['car', 'honda', 'vehicles'],
    }),
    this.ad({
      id: 'mock-vh-2',
      title: 'Yamaha YBR 125',
      description: '2021 model, fresh engine oil, new tires.',
      price: 285000,
      category: 'Vehicles',
      location: 'Faisalabad',
      seller: 'BikePoint',
      rating: 4.2,
      tags: ['bike', 'yamaha', 'vehicles'],
    }),
    this.ad({
      id: 'mock-re-1',
      title: '2 Bed Apartment DHA Phase 5',
      description: 'Furnished apartment available for rent near park.',
      price: 85000,
      category: 'Real Estate',
      location: 'Lahore',
      seller: 'Homes PK',
      rating: 4.5,
      tags: ['apartment', 'rent', 'real estate'],
    }),
    this.ad({
      id: 'mock-pr-1',
      title: '5 Marla Plot for Sale',
      description: 'Corner plot in approved society with clear documents.',
      price: 9500000,
      category: 'Property',
      location: 'Rawalpindi',
      seller: 'LandMark Realty',
      rating: 4.1,
      tags: ['plot', 'property', 'sale'],
    }),
    this.ad({
      id: 'mock-fa-1',
      title: 'Winter Jacket Men L',
      description: 'Brand new winter jacket, waterproof, size L.',
      price: 4500,
      category: 'Fashion',
      location: 'Karachi',
      seller: 'Style Street',
      rating: 4.0,
      tags: ['jacket', 'fashion', 'clothing'],
    }),
    this.ad({
      id: 'mock-hg-1',
      title: 'Dining Table Set (6 chairs)',
      description: 'Solid wood dining set, minor scratches, pickup preferred.',
      price: 32000,
      category: 'Home & Garden',
      location: 'Lahore',
      seller: 'HomeNest',
      rating: 4.3,
      tags: ['furniture', 'home', 'table'],
    }),
    this.ad({
      id: 'mock-el-4',
      title: 'Canon EOS M50',
      description: 'Mirrorless camera with 15-45mm kit lens.',
      price: 125000,
      category: 'Electronics',
      location: 'Multan',
      seller: 'PhotoMart',
      rating: 4.8,
      tags: ['camera', 'canon', 'electronics'],
    }),
    this.ad({
      id: 'mock-vh-3',
      title: 'Toyota Corolla Gli 2016',
      description: 'Family used, total genuine, alloy wheels.',
      price: 3650000,
      category: 'Vehicles',
      location: 'Islamabad',
      seller: 'Capital Motors',
      rating: 4.5,
      tags: ['car', 'toyota', 'vehicles'],
    }),
    this.ad({
      id: 'mock-fa-2',
      title: 'Running Shoes Size 42',
      description: 'Barely used running shoes, comfortable cushioning.',
      price: 6500,
      category: 'Fashion',
      location: 'Lahore',
      seller: 'Sporty',
      rating: 4.2,
      tags: ['shoes', 'fashion', 'sports'],
    }),
  ];

  async fetchAds(input: FetchAdsInput): Promise<MarketplaceAdsPage> {
    let filtered = [...this.catalog];

    if (input.category) {
      const cat = input.category.toLowerCase();
      filtered = filtered.filter((a) => a.category.toLowerCase() === cat);
    }

    if (input.query?.trim()) {
      const q = input.query.trim().toLowerCase();
      filtered = filtered.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.tags.some((t) => t.includes(q)) ||
          a.category.toLowerCase().includes(q),
      );
    }

    if (input.location?.trim()) {
      const loc = input.location.trim().toLowerCase();
      // Strict location filter — MarketplaceService widens on empty (UC-7.E2).
      filtered = filtered.filter((a) =>
        a.location.toLowerCase().includes(loc),
      );
    }

    const total = filtered.length;
    const start = (input.page - 1) * input.limit;
    const ads = filtered.slice(start, start + input.limit);

    return {
      ads,
      page: input.page,
      limit: input.limit,
      total,
      hasMore: start + ads.length < total,
    };
  }

  async fetchAdById(externalId: string): Promise<MarketplaceAd | null> {
    return this.catalog.find((a) => a.externalId === externalId) ?? null;
  }

  async fetchTrending(): Promise<MarketplaceTrendingCategory[]> {
    const counts = new Map<string, number>();
    for (const ad of this.catalog) {
      counts.set(ad.category, (counts.get(ad.category) || 0) + 1);
    }
    return MARKETPLACE_CATEGORIES.map((category, index) => ({
      category,
      adCount: counts.get(category) || 0,
      trendPercent: Math.max(5, 40 - index * 5 + (counts.get(category) || 0) * 3),
    }))
      .filter((c) => c.adCount > 0)
      .sort((a, b) => b.adCount - a.adCount || b.trendPercent - a.trendPercent);
  }

  private ad(input: {
    id: string;
    title: string;
    description: string;
    price: number;
    category: string;
    location: string;
    seller: string;
    rating: number;
    tags: string[];
  }): MarketplaceAd {
    return {
      externalId: input.id,
      title: input.title,
      description: input.description,
      price: input.price,
      currency: 'PKR',
      category: input.category,
      location: input.location,
      sellerName: input.seller,
      sellerRating: input.rating,
      imageUrl: `https://placehold.co/600x400/png?text=${encodeURIComponent(input.title)}`,
      externalUrl: `https://example.com/ads/${input.id}`,
      condition: 'Used',
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      tags: input.tags,
    };
  }
}
