import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PostDocument = HydratedDocument<Post>;

export enum PostMediaType {
  NONE = 'none',
  IMAGE = 'image',
  VIDEO = 'video',
}

/** PDL statuses; M5 AI gate publishes SAFE as PUBLISHED, else PENDING_MODERATION. */
export enum PostStatus {
  PENDING_MODERATION = 'PENDING_MODERATION',
  NEEDS_REVIEW = 'NEEDS_REVIEW',
  PUBLISHED = 'PUBLISHED',
  /** Blocked by moderation; kept for audit, never shown. */
  REJECTED = 'REJECTED',
}

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class Post {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ required: false, default: '', maxlength: 2000 })
  content!: string;

  @Prop({ required: false, default: '' })
  backgroundColor!: string;

  @Prop({ type: [String], default: [] })
  mediaUrls!: string[];

  @Prop({
    required: true,
    enum: PostMediaType,
    default: PostMediaType.NONE,
  })
  mediaType!: PostMediaType;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  likes!: Types.ObjectId[];

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  dislikes!: Types.ObjectId[];

  @Prop({ required: true, default: 0 })
  commentCount!: number;

  @Prop({ required: true, default: false, index: true })
  isDeleted!: boolean;

  @Prop({
    required: true,
    enum: PostStatus,
    default: PostStatus.PUBLISHED,
    index: true,
  })
  status!: PostStatus;

  createdAt?: Date;
  updatedAt?: Date;
}

export const PostSchema = SchemaFactory.createForClass(Post);

PostSchema.index({ authorId: 1, createdAt: -1 });
PostSchema.index({ createdAt: -1 });
PostSchema.index({ isDeleted: 1, status: 1, createdAt: -1 });
