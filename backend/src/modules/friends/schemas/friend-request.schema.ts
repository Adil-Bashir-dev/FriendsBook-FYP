import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FriendRequestDocument = HydratedDocument<FriendRequest>;

/**
 * Friendship source of truth:
 * - PENDING: unanswered request
 * - ACCEPTED: mutual friendship
 * - EXPIRED: unanswered pending that passed 30 days
 *
 * Declined requests are deleted (UC-6.1); REJECTED is not retained.
 */
export enum FriendRequestStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  EXPIRED = 'EXPIRED',
}

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class FriendRequest {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  senderId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  receiverId!: Types.ObjectId;

  @Prop({
    required: true,
    enum: FriendRequestStatus,
    default: FriendRequestStatus.PENDING,
    index: true,
  })
  status!: FriendRequestStatus;

  @Prop({ required: false })
  respondedAt?: Date;

  /** When a PENDING request becomes eligible for EXPIRED (createdAt + 30 days). */
  @Prop({ required: false, index: true })
  expiresAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const FriendRequestSchema = SchemaFactory.createForClass(FriendRequest);

FriendRequestSchema.index(
  { senderId: 1, receiverId: 1, status: 1 },
  { name: 'friend_request_pair_status' },
);
