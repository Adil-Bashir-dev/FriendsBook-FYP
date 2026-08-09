import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  FetchAdsInput,
  MarketplaceAd,
  MarketplaceAdsPage,
  MarketplaceProvider,
  MarketplaceTrendingCategory,
} from './marketplace-provider.types';

/**
 * D1=D swappable real-client stub. Configure MARKETPLACE_PROVIDER=external
 * when a concrete OLX/eBay/RapidAPI adapter is wired. Until then it fails
 * closed so MarketplaceService can serve cache / graceful errors (UC-7.E1).
 */
@Injectable()
export class ExternalMarketplaceProvider implements MarketplaceProvider {
  readonly name = 'external';

  async fetchAds(_input: FetchAdsInput): Promise<MarketplaceAdsPage> {
    throw new ServiceUnavailableException(
      'External marketplace provider is not configured.',
    );
  }

  async fetchAdById(_externalId: string): Promise<MarketplaceAd | null> {
    throw new ServiceUnavailableException(
      'External marketplace provider is not configured.',
    );
  }

  async fetchTrending(): Promise<MarketplaceTrendingCategory[]> {
    throw new ServiceUnavailableException(
      'External marketplace provider is not configured.',
    );
  }
}
