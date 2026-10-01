import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  FetchAdsInput,
  MarketplaceAd,
  MarketplaceAdsPage,
  MarketplaceProvider,
  MarketplaceTrendingCategory,
} from './marketplace-provider.types';
import { ExternalMarketplaceProvider } from './external-marketplace.provider';
import { MockMarketplaceProvider } from './mock-marketplace.provider';

/**
 * Uses the external adapter when configured; falls back to mock catalog so
 * MARKETPLACE_PROVIDER=external still works in demo/single-server setups.
 */
@Injectable()
export class FallbackMarketplaceProvider implements MarketplaceProvider {
  readonly name = 'external-fallback';
  private readonly logger = new Logger(FallbackMarketplaceProvider.name);

  constructor(
    private readonly external: ExternalMarketplaceProvider,
    private readonly mock: MockMarketplaceProvider,
  ) {}

  private shouldFallback(error: unknown): boolean {
    return error instanceof ServiceUnavailableException;
  }

  async fetchAds(input: FetchAdsInput): Promise<MarketplaceAdsPage> {
    try {
      return await this.external.fetchAds(input);
    } catch (error) {
      if (!this.shouldFallback(error)) throw error;
      this.logger.warn('External marketplace unavailable; using mock catalog');
      return this.mock.fetchAds(input);
    }
  }

  async fetchAdById(externalId: string): Promise<MarketplaceAd | null> {
    try {
      return await this.external.fetchAdById(externalId);
    } catch (error) {
      if (!this.shouldFallback(error)) throw error;
      return this.mock.fetchAdById(externalId);
    }
  }

  async fetchTrending(): Promise<MarketplaceTrendingCategory[]> {
    try {
      return await this.external.fetchTrending();
    } catch (error) {
      if (!this.shouldFallback(error)) throw error;
      return this.mock.fetchTrending();
    }
  }
}
