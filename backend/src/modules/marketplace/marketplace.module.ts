import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { MARKETPLACE_PROVIDER_TOKEN } from '../../common/constants/marketplace.constants';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { JazzCashController } from './jazzcash.controller';
import { JazzCashService } from './jazzcash.service';
import { ListingsService } from './listings.service';
import { MarketplaceController } from './marketplace.controller';
import { MarketplaceRateLimiter } from './marketplace-rate-limiter';
import { MarketplaceService } from './marketplace.service';
import { ExternalMarketplaceProvider } from './providers/external-marketplace.provider';
import { FallbackMarketplaceProvider } from './providers/fallback-marketplace.provider';
import { MockMarketplaceProvider } from './providers/mock-marketplace.provider';
import { CartItem, CartItemSchema } from './schemas/cart-item.schema';
import { Listing, ListingSchema } from './schemas/listing.schema';
import { ListingReview, ListingReviewSchema } from './schemas/listing-review.schema';
import { ListingView, ListingViewSchema } from './schemas/listing-view.schema';
import {
  MarketplaceCache,
  MarketplaceCacheSchema,
} from './schemas/marketplace-cache.schema';
import {
  MarketplaceOrder,
  MarketplaceOrderSchema,
} from './schemas/marketplace-order.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MarketplaceCache.name, schema: MarketplaceCacheSchema },
      { name: Listing.name, schema: ListingSchema },
      { name: CartItem.name, schema: CartItemSchema },
      { name: MarketplaceOrder.name, schema: MarketplaceOrderSchema },
      { name: ListingReview.name, schema: ListingReviewSchema },
      { name: ListingView.name, schema: ListingViewSchema },
    ]),
    UsersModule,
    MediaModule,
    NotificationsModule,
  ],
  controllers: [MarketplaceController, JazzCashController],
  providers: [
    MarketplaceService,
    ListingsService,
    JazzCashService,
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
