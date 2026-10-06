import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ReelShareDocument = HydratedDocument<ReelShare>;

/** A reference to an original reel. The reel video is not copied. */
@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class ReelShare {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  sharerId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Reel', required: true, index: true })
  reelId!: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ReelShareSchema = SchemaFactory.createForClass(ReelShare);

ReelShareSchema.index(
  { sharerId: 1, reelId: 1 },
  { unique: true, name: 'reel_share_sharer_reel_unique' },
);
