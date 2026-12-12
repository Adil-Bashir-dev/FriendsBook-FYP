import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ModerationQueueDocument = HydratedDocument<ModerationQueue>;

export enum ModerationContentType {
  POST = 'post',
  COMMENT = 'comment',
  IMAGE = 'image',
  REEL = 'reel',
  STORY = 'story',
}

export enum ModerationVerdict {
  SAFE = 'SAFE',
  UNSAFE = 'UNSAFE',
  LOW_CONFIDENCE = 'LOW_CONFIDENCE',
}

export enum ModerationQueueStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  NEEDS_REVIEW = 'NEEDS_REVIEW',
}

export enum ModerationFlaggedBy {
  AI = 'ai',
  USER = 'user',
}

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class ModerationQueue {
  @Prop({ type: Types.ObjectId, required: false, index: true })
  contentId?: Types.ObjectId;

  @Prop({ required: true, enum: ModerationContentType, index: true })
  contentType!: ModerationContentType;

  @Prop({ required: false })
  contentUrl?: string;

  @Prop({ required: false, enum: ModerationVerdict })
  verdict?: ModerationVerdict;

  @Prop({ required: false, min: 0, max: 100 })
  confidenceScore?: number;

  @Prop({
    required: true,
    enum: ModerationQueueStatus,
    default: ModerationQueueStatus.PENDING,
    index: true,
  })
  status!: ModerationQueueStatus;

  @Prop({ required: true, enum: ModerationFlaggedBy })
  flaggedBy!: ModerationFlaggedBy;

  @Prop({ required: false, default: '' })
  reason!: string;

  /** Re-check attempts for content held because the provider was unavailable. */
  @Prop({ required: true, default: 0 })
  retryAttempts!: number;

  /** Claimed by a re-check until this time, so one item is never processed twice at once. */
  @Prop({ required: false })
  lockedUntil?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ModerationQueueSchema =
  SchemaFactory.createForClass(ModerationQueue);

ModerationQueueSchema.index({ contentId: 1, createdAt: -1 });
ModerationQueueSchema.index({ status: 1, createdAt: -1 });
