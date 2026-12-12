import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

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

  createdAt?: Date;
  updatedAt?: Date;
}

export const ReelSchema = SchemaFactory.createForClass(Reel);

ReelSchema.index({ authorId: 1, createdAt: -1 });
ReelSchema.index({ createdAt: -1 });
