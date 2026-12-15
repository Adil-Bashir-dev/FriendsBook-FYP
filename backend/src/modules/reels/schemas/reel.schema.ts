import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  CategoryStatus,
  CONTENT_CATEGORIES,
  type ContentCategory,
} from '../../../common/constants/interest.constants';

export type ReelDocument = HydratedDocument<Reel>;

export enum ReelStatus {
  PENDING_MODERATION = 'PENDING_MODERATION',
  NEEDS_REVIEW = 'NEEDS_REVIEW',
  PUBLISHED = 'PUBLISHED',
  /** Blocked by moderation; kept for audit, never shown. */
  REJECTED = 'REJECTED',
}

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class Reel {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ required: false, default: '', maxlength: 2000 })
  caption!: string;

  @Prop({ required: true })
  videoUrl!: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  likes!: Types.ObjectId[];

  @Prop({ required: true, default: 0 })
  commentCount!: number;

  @Prop({ required: true, default: 0 })
  views!: number;

  @Prop({ required: true, default: false, index: true })
  isDeleted!: boolean;

  @Prop({
    required: true,
    enum: ReelStatus,
    default: ReelStatus.PUBLISHED,
    index: true,
  })
  status!: ReelStatus;

  /** Topic chosen by the AI categorizer; absent until categoryStatus is completed. */
  @Prop({ type: String, enum: CONTENT_CATEGORIES, required: false })
  category?: ContentCategory;

  @Prop({
    type: String,
    enum: CategoryStatus,
    default: CategoryStatus.PENDING,
  })
  categoryStatus!: CategoryStatus;

  @Prop({ required: false })
  categorizedAt?: Date;

  @Prop({ required: false, default: 0 })
  categoryAttempts!: number;

  /** The categorizer leaves the item alone until then. */
  @Prop({ required: false })
  categoryNextAttemptAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ReelSchema = SchemaFactory.createForClass(Reel);

ReelSchema.index({ authorId: 1, createdAt: -1 });
ReelSchema.index({ createdAt: -1 });
// Home feed: one category at a time, newest first.
ReelSchema.index({
  status: 1,
  isDeleted: 1,
  category: 1,
  createdAt: -1,
  _id: -1,
});
// Categorizer queue.
ReelSchema.index({ categoryStatus: 1, categoryNextAttemptAt: 1 });
