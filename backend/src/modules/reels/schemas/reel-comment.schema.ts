import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ReelCommentDocument = HydratedDocument<ReelComment>;

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class ReelComment {
  @Prop({ type: Types.ObjectId, ref: 'Reel', required: true, index: true })
  reelId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 2000 })
  content!: string;

  @Prop({ required: true, default: false, index: true })
  isDeleted!: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ReelCommentSchema = SchemaFactory.createForClass(ReelComment);

ReelCommentSchema.index({ reelId: 1, createdAt: 1 });
