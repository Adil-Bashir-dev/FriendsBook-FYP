import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { CHAT_TEXT_MAX_LENGTH } from '../../../common/constants/content.constants';

export type MessageDocument = HydratedDocument<Message>;

export enum MessageStatus {
  SENT = 'sent',
  DELIVERED = 'delivered',
  SEEN = 'seen',
}

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class Message {
  @Prop({ type: Types.ObjectId, ref: 'Conversation', required: true, index: true })
  conversationId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  senderId!: Types.ObjectId;

  @Prop({ required: false, default: '', maxlength: CHAT_TEXT_MAX_LENGTH })
  content!: string;

  @Prop({ required: false })
  imageUrl?: string;

  @Prop({ required: false })
  videoUrl?: string;

  @Prop({ required: false })
  audioUrl?: string;

  @Prop({
    required: true,
    enum: MessageStatus,
    default: MessageStatus.SENT,
    index: true,
  })
  status!: MessageStatus;

  /** Optional client id for reconnect dedupe */
  @Prop({ required: false })
  clientMessageId?: string;

  @Prop({ required: false })
  editedAt?: Date;

  @Prop({ required: false })
  deletedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const MessageSchema = SchemaFactory.createForClass(Message);

MessageSchema.index({ conversationId: 1, createdAt: -1 });
MessageSchema.index(
  { conversationId: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: 'string' } },
  },
);
