import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type MarketplaceOrderDocument = HydratedDocument<MarketplaceOrder>;

export enum OrderStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export enum PaymentMethod {
  ONLINE = 'online',
  COD = 'cod',
}

export enum PaymentStatus {
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  PAY_ON_DELIVERY = 'pay_on_delivery',
}

@Schema({ timestamps: true })
export class MarketplaceOrder {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  buyerId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  sellerId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Listing', required: true, index: true })
  listingId!: Types.ObjectId;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: false, default: '' })
  imageUrl!: string;

  @Prop({ required: true })
  unitPrice!: number;

  @Prop({ required: true, min: 1 })
  quantity!: number;

  @Prop({ required: true })
  total!: number;

  @Prop({ required: true, enum: OrderStatus, default: OrderStatus.PENDING, index: true })
  status!: OrderStatus;

  @Prop({ required: false, default: '' })
  buyerName!: string;

  @Prop({ required: false, default: '' })
  phone!: string;

  @Prop({ required: false, default: '' })
  address!: string;

  @Prop({ required: false, default: '' })
  city!: string;

  @Prop({ required: false, default: '' })
  postalCode!: string;

  @Prop({ required: false, enum: PaymentMethod, default: PaymentMethod.COD })
  paymentMethod!: PaymentMethod;

  @Prop({ required: false, enum: PaymentStatus, default: PaymentStatus.PENDING })
  paymentStatus!: PaymentStatus;

  @Prop({ required: false, default: true })
  stockHeld!: boolean;

  @Prop({ required: false })
  txnRefNo?: string;

  @Prop({ required: false, default: '' })
  jazzcashRetrievalRef!: string;

  @Prop({ required: false, default: '' })
  jazzcashResponseCode!: string;

  @Prop({ required: false, default: '' })
  jazzcashResponseMessage!: string;

  /** 'safepay' for SafePay attempts. Older online orders without it were JazzCash. */
  @Prop({ required: false })
  paymentProvider?: string;

  /** Latest SafePay tracker for this order. */
  @Prop({ required: false })
  safepayTracker?: string;

  /** Every tracker issued for this order, so a late callback from an older attempt still matches. */
  @Prop({ type: [String], required: false, default: undefined })
  safepayTrackers?: string[];

  @Prop({ required: false, default: '' })
  safepayState!: string;

  @Prop({ required: false, default: 0 })
  paidAmount!: number;

  @Prop({ required: false })
  paidAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const MarketplaceOrderSchema = SchemaFactory.createForClass(MarketplaceOrder);
MarketplaceOrderSchema.index({ txnRefNo: 1 }, { unique: true, sparse: true });
MarketplaceOrderSchema.index({ safepayTrackers: 1 }, { sparse: true });
MarketplaceOrderSchema.index({ buyerId: 1, createdAt: -1 });
MarketplaceOrderSchema.index({ sellerId: 1, createdAt: -1 });
