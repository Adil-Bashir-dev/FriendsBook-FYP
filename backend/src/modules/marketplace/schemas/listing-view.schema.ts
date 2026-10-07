import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ListingViewDocument = HydratedDocument<ListingView>;

/** One row per person per product. The unique index is what stops repeat views. */
@Schema({ timestamps: true })
export class ListingView {
  @Prop({ type: Types.ObjectId, ref: 'Listing', required: true })
  listingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  viewerId!: Types.ObjectId;
}

export const ListingViewSchema = SchemaFactory.createForClass(ListingView);

ListingViewSchema.index({ listingId: 1, viewerId: 1 }, { unique: true });
