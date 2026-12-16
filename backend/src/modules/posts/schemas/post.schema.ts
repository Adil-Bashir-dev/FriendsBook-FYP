import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  CategoryStatus,
  CONTENT_CATEGORIES,
  type ContentCategory,
} from '../../../common/constants/interest.constants';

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
  loves!: Types.ObjectId[];

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  smiles!: Types.ObjectId[];

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  dislikes!: Types.ObjectId[];

  /** Goes up with every reaction change, so clients can ignore updates that arrive late. */
  @Prop({ required: false, default: 0 })
  reactionVersion!: number;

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

export const PostSchema = SchemaFactory.createForClass(Post);

PostSchema.index({ authorId: 1, createdAt: -1 });
PostSchema.index({ createdAt: -1 });
// Home feed: one category at a time, newest first.
PostSchema.index({
  status: 1,
  isDeleted: 1,
  category: 1,
  createdAt: -1,
  _id: -1,
});
// Categorizer queue.
PostSchema.index({ categoryStatus: 1, categoryNextAttemptAt: 1 });
PostSchema.index({ isDeleted: 1, status: 1, createdAt: -1 });
