import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  ModerationContentType,
  ModerationVerdict,
} from './moderation-queue.schema';

export type ModerationViolationDocument = HydratedDocument<ModerationViolation>;

export enum ModerationAction {
  /** Ambiguous result: content kept hidden, no penalty, waiting for a human review. */
  HELD_FOR_REVIEW = 'held_for_review',
  CONTENT_REMOVED = 'content_removed',
  CONTENT_REMOVED_ACCOUNT_SUSPENDED = 'content_removed_account_suspended',
}

export enum ModerationReviewStatus {
  PENDING_REVIEW = 'pending_review',
  UPHELD = 'upheld',
  OVERTURNED = 'overturned',
}

export enum ModerationAppealStatus {
  NONE = 'none',
  REQUESTED = 'requested',
  RESOLVED = 'resolved',
}

export enum ModerationEmailStatus {
  NOT_REQUIRED = 'not_required',
  PENDING = 'pending',
  SENDING = 'sending',
  /** Accepted by the email provider; see emailDelivery for what happened afterwards. */
  SENT = 'sent',
  FAILED = 'failed',
}

/** One enforcement decision for one moderation result (audit trail, review and appeals). */
@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class ModerationViolation {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  /** The moderation result this decision came from; unique so it is enforced only once. */
  @Prop({ type: Types.ObjectId, required: true, unique: true })
  queueId!: Types.ObjectId;

  @Prop({ type: String, required: true, enum: ModerationContentType })
  contentType!: ModerationContentType;

  @Prop({ type: Types.ObjectId, required: false, index: true })
  contentId?: Types.ObjectId;

  @Prop({ type: [String], default: [] })
  categories!: string[];

  @Prop({ type: Object, default: {} })
  categoryScores!: Record<string, number>;

  @Prop({ type: String, required: true, enum: ModerationVerdict })
  verdict!: ModerationVerdict;

  @Prop({ required: false, min: 0, max: 100 })
  confidenceScore?: number;

  @Prop({ required: false, default: '' })
  reason!: string;

  @Prop({ type: String, required: true, enum: ModerationAction })
  action!: ModerationAction;

  @Prop({ required: true, default: true })
  contentRemoved!: boolean;

  @Prop({ required: true, default: false })
  accountSuspended!: boolean;

  /** Rejected media moved out of the public uploads folder (server paths, never exposed). */
  @Prop({ type: [String], default: [] })
  quarantinedMedia!: string[];

  @Prop({
    type: String,
    required: true,
    enum: ModerationReviewStatus,
    default: ModerationReviewStatus.PENDING_REVIEW,
  })
  reviewStatus!: ModerationReviewStatus;

  @Prop({
    type: String,
    required: true,
    enum: ModerationAppealStatus,
    default: ModerationAppealStatus.NONE,
  })
  appealStatus!: ModerationAppealStatus;

  @Prop({ type: String, required: true, enum: ModerationEmailStatus })
  emailStatus!: ModerationEmailStatus;

  @Prop({ required: false })
  emailSentAt?: Date;

  /** The provider's id for the notice, to trace it in the provider's logs. */
  @Prop({ required: false })
  emailMessageId?: string;

  /** What the provider reported after accepting the notice. */
  @Prop({ type: String, required: false })
  emailDelivery?: 'delivered' | 'failed' | 'unconfirmed';

  createdAt?: Date;
  updatedAt?: Date;
}

export const ModerationViolationSchema =
  SchemaFactory.createForClass(ModerationViolation);

ModerationViolationSchema.index({ userId: 1, createdAt: -1 });
ModerationViolationSchema.index({ reviewStatus: 1, createdAt: -1 });
