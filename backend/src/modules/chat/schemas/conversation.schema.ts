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
  /** Exactly two participants for 1:1 chat (D1=A). Stored sorted. */
  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], required: true })
  participants!: Types.ObjectId[];

  /**
   * Sorted "userA:userB" key. A unique index on the participants array itself
   * is multikey and would allow each user to appear in only one conversation.
   */
  @Prop({ type: String, required: false })
  pairKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'Message', required: false })
  lastMessageId?: Types.ObjectId;

  @Prop({ type: [ConversationParticipantState], default: [] })
  participantStates!: ConversationParticipantState[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const ConversationSchema = SchemaFactory.createForClass(Conversation);

/** The database rule behind "one conversation per pair". */
export const PAIR_KEY_INDEX = [
  { pairKey: 1 },
  { unique: true, sparse: true, name: 'conversation_pair_key_unique' },
] as const;

ConversationSchema.index(...PAIR_KEY_INDEX);
ConversationSchema.index({ participants: 1 });
ConversationSchema.index({ updatedAt: -1 });
