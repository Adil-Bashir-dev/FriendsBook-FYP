import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PostShareDocument = HydratedDocument<PostShare>;

/** A reference to an original post. The post content is not copied. */
@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class PostShare {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  sharerId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Post', required: true, index: true })
  postId!: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const PostShareSchema = SchemaFactory.createForClass(PostShare);

PostShareSchema.index(
  { sharerId: 1, postId: 1 },
  { unique: true, name: 'post_share_sharer_post_unique' },
);
