import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  REACTION_TYPES,
  type ReactionType,
} from '../../../common/constants/reaction.constants';

export type NotificationDocument = HydratedDocument<Notification>;

/** Confirmed M3 types; like/dislike/comment/message reserved for M4/M7. */
export enum NotificationType {
  FRIEND_REQUEST = 'friend_request',
  FRIEND_ACCEPT = 'friend_accept',
  FOLLOW = 'follow',
  LIKE = 'like',
  DISLIKE = 'dislike',
  COMMENT = 'comment',
  SHARE = 'share',
  MESSAGE = 'message',
  ORDER = 'order',
}

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class Notification {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  recipientId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false, index: true })
  actorId?: Types.ObjectId;

  @Prop({
    required: true,
    enum: NotificationType,
    index: true,
  })
  type!: NotificationType;

  @Prop({ type: Types.ObjectId, required: false })
  referenceId?: Types.ObjectId;

  /** Optional related id, such as the comment that produced this notification. */
  @Prop({ type: Types.ObjectId, required: false })
  contextId?: Types.ObjectId;

  /** Which reaction a post received. Absent on older likes and on story likes. */
  @Prop({ type: String, enum: REACTION_TYPES, required: false })
  reaction?: ReactionType;

  @Prop({ required: true })
  message!: string;

  @Prop({ required: true, default: false, index: true })
  isRead!: boolean;

  /** Incoming friend-request actions are finished (accepted, declined, or cancelled). */
  @Prop({ required: true, default: false })
  isHandled!: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);

NotificationSchema.index(
  { recipientId: 1, isRead: 1, createdAt: -1 },
  { name: 'notification_recipient_read_created' },
);
