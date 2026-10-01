import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { MARKETPLACE_PROVIDER_TOKEN } from '../../common/constants/marketplace.constants';
import { UsersModule } from '../users/users.module';
import { MarketplaceController } from './marketplace.controller';
import { MarketplaceRateLimiter } from './marketplace-rate-limiter';
import { MarketplaceService } from './marketplace.service';
import { ExternalMarketplaceProvider } from './providers/external-marketplace.provider';
import { FallbackMarketplaceProvider } from './providers/fallback-marketplace.provider';
import { MockMarketplaceProvider } from './providers/mock-marketplace.provider';
import {
  MarketplaceCache,
  MarketplaceCacheSchema,
} from './schemas/marketplace-cache.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MarketplaceCache.name, schema: MarketplaceCacheSchema },
    ]),
    UsersModule,
  ],
  controllers: [MarketplaceController],
  providers: [
    MarketplaceService,
    MarketplaceRateLimiter,
    MockMarketplaceProvider,
    ExternalMarketplaceProvider,
    FallbackMarketplaceProvider,
    {
      provide: MARKETPLACE_PROVIDER_TOKEN,
      inject: [ConfigService, MockMarketplaceProvider, FallbackMarketplaceProvider],
      useFactory: (
        config: ConfigService,
        mock: MockMarketplaceProvider,
        fallback: FallbackMarketplaceProvider,
      ) => {
        const provider =
          config.get<string>('marketplace.provider') ||
          process.env.MARKETPLACE_PROVIDER ||
          'mock';
        return provider === 'external' ? fallback : mock;
      },
    },
  ],
  exports: [MarketplaceService],
})
export class MarketplaceModule {}
