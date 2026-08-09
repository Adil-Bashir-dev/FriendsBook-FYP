import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MarketplaceCacheDocument = HydratedDocument<MarketplaceCache>;

@Schema({ timestamps: false })
export class MarketplaceCache {
  /** Composite cache key: category + query + location (D8=B) */
  @Prop({ required: true, unique: true, index: true })
  cacheKey!: string;

  @Prop({ required: true, index: true })
  category!: string;

  @Prop({ required: false, default: '' })
  query!: string;

  @Prop({ required: false, default: '' })
  location!: string;

  @Prop({ type: Object, required: true })
  adsData!: Record<string, unknown>;

  @Prop({ required: true })
  fetchedAt!: Date;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const MarketplaceCacheSchema =
  SchemaFactory.createForClass(MarketplaceCache);

MarketplaceCacheSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'marketplace_cache_ttl' },
);
MarketplaceCacheSchema.index({ category: 1 });
