import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ListingReviewDocument = HydratedDocument<ListingReview>;

@Schema({ timestamps: true })
export class ListingReview {
  @Prop({ type: Types.ObjectId, ref: 'MarketplaceOrder', required: true, unique: true })
  orderId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Listing', required: true, index: true })
  listingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  sellerId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  buyerId!: Types.ObjectId;

  @Prop({ required: true, min: 1, max: 5 })
  rating!: number;

  @Prop({ required: false, default: '', trim: true })
  comment!: string;

  createdAt?: Date;
}

export const ListingReviewSchema = SchemaFactory.createForClass(ListingReview);
