export type MarketplaceAd = {
  externalId: string;
  title: string;
  description: string;
  price: number;
  currency: string;
  category: string;
  location: string;
  sellerName: string;
  sellerRating: number;
  imageUrl: string;
  externalUrl: string;
  condition: string;
  createdAt: string;
  tags: string[];
};

export type MarketplaceAdsPage = {
  ads: MarketplaceAd[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
};

export type MarketplaceTrendingCategory = {
  category: string;
  adCount: number;
  trendPercent: number;
};

export type FetchAdsInput = {
  category?: string;
  query?: string;
  location?: string;
  page: number;
  limit: number;
};

export interface MarketplaceProvider {
  readonly name: string;
  fetchAds(input: FetchAdsInput): Promise<MarketplaceAdsPage>;
  fetchAdById(externalId: string): Promise<MarketplaceAd | null>;
  fetchTrending(): Promise<MarketplaceTrendingCategory[]>;
}
