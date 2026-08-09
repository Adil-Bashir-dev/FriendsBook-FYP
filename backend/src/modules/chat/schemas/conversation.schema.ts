import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ConversationDocument = HydratedDocument<Conversation>;

@Schema({ _id: false })
export class ConversationParticipantState {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  /** D8=B */
  @Prop({ required: true, default: 0, min: 0 })
  unreadCount!: number;

  @Prop({ required: false })
  lastReadAt?: Date;
}

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class Conversation {
  /** Exactly two participants for 1:1 chat (D1=A). Stored sorted for uniqueness. */
  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], required: true })
  participants!: Types.ObjectId[];

  @Prop({ type: Types.ObjectId, ref: 'Message', required: false })
  lastMessageId?: Types.ObjectId;

  @Prop({ type: [ConversationParticipantState], default: [] })
  participantStates!: ConversationParticipantState[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const ConversationSchema = SchemaFactory.createForClass(Conversation);

ConversationSchema.index(
  { participants: 1 },
  { unique: true, name: 'conversation_participants_unique' },
);
ConversationSchema.index({ updatedAt: -1 });
