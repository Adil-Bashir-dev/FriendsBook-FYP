import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ListingDocument = HydratedDocument<Listing>;

export enum ListingStatus {
  DRAFT = 'draft',
  AVAILABLE = 'available',
  SOLD = 'sold',
}

export enum ListingCondition {
  NEW = 'New',
  LIKE_NEW = 'Like New',
  USED = 'Used',
  REFURBISHED = 'Refurbished',
}

@Schema({ timestamps: true })
export class Listing {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  sellerId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ required: true, trim: true })
  description!: string;

  @Prop({ required: true, min: 0 })
  price!: number;

  @Prop({ required: true, default: 'PKR' })
  currency!: string;

  @Prop({ required: true, index: true })
  category!: string;

  @Prop({ required: false, default: '', trim: true })
  subcategory!: string;

  @Prop({ required: true, enum: ListingCondition })
  condition!: ListingCondition;

  @Prop({ required: true, trim: true, index: true })
  location!: string;

  @Prop({ type: Object, required: true, default: {} })
  specifications!: Record<string, string>;

  @Prop({ required: true, min: 0, default: 1 })
  quantity!: number;

  @Prop({ required: true, enum: ListingStatus, default: ListingStatus.AVAILABLE, index: true })
  status!: ListingStatus;

  @Prop({ type: [String], required: true, default: [] })
  images!: string[];

  @Prop({ required: true, default: 0 })
  viewCount!: number;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ListingSchema = SchemaFactory.createForClass(Listing);

ListingSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
ListingSchema.index({ category: 1, status: 1, createdAt: -1 });
ListingSchema.index({ location: 1, status: 1 });
ListingSchema.index({ price: 1, status: 1 });
ListingSchema.index({ createdAt: -1 });
