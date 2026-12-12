import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type StoryDocument = HydratedDocument<Story>;

export enum StoryMediaType {
  IMAGE = 'image',
  VIDEO = 'video',
  TEXT = 'text',
}

/** M6 D6=C: pending follows M5 post pattern; only PUBLISHED appears in public bar. */
export enum StoryStatus {
  PENDING_MODERATION = 'PENDING_MODERATION',
  PUBLISHED = 'PUBLISHED',
  /** Blocked by moderation; kept for audit, never shown. */
  REJECTED = 'REJECTED',
}

@Schema({ _id: false })
export class StoryViewerEntry {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ required: true, default: () => new Date() })
  viewedAt!: Date;
}

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class Story {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ required: false, default: '' })
  mediaUrl!: string;

  @Prop({
    required: true,
    enum: StoryMediaType,
    default: StoryMediaType.IMAGE,
  })
  mediaType!: StoryMediaType;

  /** Story text, or an optional caption on a photo or video. */
  @Prop({ required: false, default: '' })
  caption!: string;

  /** Background for text-only stories. Empty for photo and video stories. */
  @Prop({ required: false, default: '' })
  backgroundColor!: string;

  @Prop({ required: false })
  durationSeconds?: number;

  @Prop({ type: [StoryViewerEntry], default: [] })
  viewers!: StoryViewerEntry[];

  /** One like per user. Existing stories omit this field until the first like. */
  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  likes!: Types.ObjectId[];

  /** Indexed only via TTL below (D7=A) — do not also set index:true here. */
  @Prop({ required: true })
  expiresAt!: Date;

  @Prop({
    required: true,
    enum: StoryStatus,
    default: StoryStatus.PUBLISHED,
    index: true,
  })
  status!: StoryStatus;

  createdAt?: Date;
  updatedAt?: Date;
}

export const StorySchema = SchemaFactory.createForClass(Story);

StorySchema.index({ authorId: 1, createdAt: -1 });
StorySchema.index({ status: 1, expiresAt: 1 });
/** D7=A: MongoDB TTL deletes document when expiresAt is reached (PER-4 ~+5 min). */
StorySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
