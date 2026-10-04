import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CHAT_IMAGE_MAX_BYTES,
  CHAT_IMAGE_MIME_TYPES,
  CHAT_TEXT_MAX_LENGTH,
} from '../../common/constants/content.constants';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import {
  Conversation,
  ConversationDocument,
} from './schemas/conversation.schema';
import {
  Message,
  MessageDocument,
  MessageStatus,
} from './schemas/message.schema';

@Injectable()
export class ChatService implements OnModuleInit {
  /** userId -> conversation currently open on a specific socket */
  private readonly activeConversationByUser = new Map<
    string,
    { conversationId: string; socketId: string }
  >();

  constructor(
    @InjectModel(Conversation.name)
    private readonly conversationModel: Model<ConversationDocument>,
    @InjectModel(Message.name)
    private readonly messageModel: Model<MessageDocument>,
    private readonly friendsService: FriendsService,
    private readonly usersService: UsersService,
    private readonly mediaService: MediaService,
    private readonly moderationService: ModerationService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  async onModuleInit() {
    await this.repairConversationIndexes();
  }

  /** One conversation per user pair, even when a user already chats with someone else. */
  private pairKeyFor(userA: string, userB: string) {
    return [userA, userB].sort().join(':');
  }

  private async repairConversationIndexes() {
    const collection = this.conversationModel.collection;
    const indexes = await collection.indexes();
    for (const index of indexes) {
      const keys = Object.keys(index.key || {});
      if (
        index.unique &&
        index.name &&
        keys.length === 1 &&
        keys[0] === 'participants'
      ) {
        await collection.dropIndex(index.name);
      }
    }

    const missing = await this.conversationModel
      .find({
        $or: [{ pairKey: { $exists: false } }, { pairKey: null }, { pairKey: '' }],
      })
      .exec();
    for (const conversation of missing) {
      const ids = conversation.participants.map((id) => id.toString());
      if (ids.length !== 2) continue;
      conversation.pairKey = this.pairKeyFor(ids[0], ids[1]);
      try {
        await conversation.save();
      } catch {
        // This pair is already stored on another document.
      }
    }
  }

  setActiveConversation(
    userId: string,
    conversationId: string | null,
    socketId?: string,
  ) {
    if (!conversationId) {
      const current = this.activeConversationByUser.get(userId);
      if (!socketId || !current || current.socketId === socketId) {
        this.activeConversationByUser.delete(userId);
      }
      return;
    }
    this.activeConversationByUser.set(userId, {
      conversationId,
      socketId: socketId || '',
    });
  }

  /** Drop the open-chat flag when that socket disconnects. */
  clearActiveConversationForSocket(userId: string, socketId: string) {
    const current = this.activeConversationByUser.get(userId);
    if (current?.socketId === socketId) {
      this.activeConversationByUser.delete(userId);
    }
  }

  isViewingConversation(userId: string, conversationId: string): boolean {
    return (
      this.activeConversationByUser.get(userId)?.conversationId ===
      conversationId
    );
  }

  async listConversations(userId: string) {
    const uid = new Types.ObjectId(userId);
    const conversations = await this.conversationModel
      .find({ participants: uid })
      .sort({ updatedAt: -1 })
      .exec();

    const items = await Promise.all(
      conversations.map((c) => this.toConversationDto(c, userId)),
    );
    return { conversations: items };
  }

  /** People search inside Messages: accepted friends only, matched by name as typed. */
  async searchFriends(userId: string, query: string) {
    const trimmed = (query || '').trim();
    if (!trimmed) return { users: [] };

    const friendIds = await this.friendsService.getFriendIds(userId);
    const friends = await this.usersService.findByIds(friendIds);
    const needle = trimmed.toLowerCase();
    const users = friends
      .filter((user) => (user.fullName || '').toLowerCase().includes(needle))
      .slice(0, 20)
      .map((user) => this.usersService.toPublicUser(user));
    return { users };
  }

  async getOrCreateConversation(userId: string, friendId: string) {
    if (!Types.ObjectId.isValid(friendId)) {
      throw new BadRequestException('Invalid friend id.');
    }
    if (userId === friendId) {
      throw new BadRequestException('You cannot chat with yourself.');
    }
    if (!(await this.friendsService.areFriends(userId, friendId))) {
      throw new ForbiddenException(
        'You can only chat with connected friends.',
      );
    }

    const conversation = await this.findOrCreateConversationDoc(
      userId,
      friendId,
    );
    return {
      conversation: await this.toConversationDto(conversation, userId),
    };
  }

  async listMessages(
    userId: string,
    conversationId: string,
    opts: { before?: string; limit?: number } = {},
  ) {
    const conversation = await this.requireParticipant(
      userId,
      conversationId,
    );
    const limit = Math.min(Math.max(opts.limit ?? 30, 1), 50);
    const filter: Record<string, unknown> = {
      conversationId: conversation._id,
    };

    if (opts.before) {
      if (!Types.ObjectId.isValid(opts.before)) {
        throw new BadRequestException('Invalid before cursor.');
      }
      const cursor = await this.messageModel.findById(opts.before).exec();
      if (cursor) {
        filter.createdAt = { $lt: cursor.createdAt };
      }
    }

    const messages = await this.messageModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();

    const ordered = messages.reverse();
    return {
      conversationId,
      messages: ordered.map((m) => this.toMessageDto(m)),
      limit,
      nextBefore:
        ordered.length > 0 ? ordered[0].id ?? ordered[0]._id.toString() : null,
    };
  }

  async uploadChatImage(userId: string, file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('An image file is required.');
    }
    const mime = file.mimetype || '';
    if (!(CHAT_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
      throw new BadRequestException(
        'Unsupported format. Use JPG or PNG for chat images.',
      );
    }
    if (file.size > CHAT_IMAGE_MAX_BYTES) {
      throw new BadRequestException('Image exceeds 10MB limit.');
    }
    const [stored] = await this.mediaService.saveUploads([file], {
      allowImages: true,
      allowVideo: false,
      imageMimeTypes: CHAT_IMAGE_MIME_TYPES,
      imageMaxBytes: CHAT_IMAGE_MAX_BYTES,
    });
    return { imageUrl: stored.url, uploaderId: userId };
  }

  /**
   * Socket primary send path (D10=A).
   */
  async sendMessage(input: {
    senderId: string;
    recipientId?: string;
    conversationId?: string;
    content?: string;
    imageUrl?: string;
    clientMessageId?: string;
  }) {
    const text = (input.content || '').trim();
    const imageUrl = (input.imageUrl || '').trim() || undefined;

    if (!text && !imageUrl) {
      throw new BadRequestException('Message cannot be empty.');
    }
    if (text.length > CHAT_TEXT_MAX_LENGTH) {
      throw new BadRequestException(
        `Message cannot exceed ${CHAT_TEXT_MAX_LENGTH} characters.`,
      );
    }

    await this.assertChatContentAllowed(text, imageUrl);

    let conversation: ConversationDocument;
    let recipientId: string;

    if (input.conversationId) {
      conversation = await this.requireParticipant(
        input.senderId,
        input.conversationId,
      );
      recipientId = conversation.participants
        .map((p) => p.toString())
        .find((id) => id !== input.senderId)!;
    } else if (input.recipientId) {
      if (
        !(await this.friendsService.areFriends(
          input.senderId,
          input.recipientId,
        ))
      ) {
        throw new ForbiddenException(
          'You can only chat with connected friends.',
        );
      }
      conversation = await this.findOrCreateConversationDoc(
        input.senderId,
        input.recipientId,
      );
      recipientId = input.recipientId;
    } else {
      throw new BadRequestException(
        'conversationId or recipientId is required.',
      );
    }

    if (input.clientMessageId) {
      const existing = await this.messageModel
        .findOne({
          conversationId: conversation._id,
          clientMessageId: input.clientMessageId,
        })
        .exec();
      if (existing) {
        return {
          message: this.toMessageDto(existing),
          conversation: await this.toConversationDto(
            conversation,
            input.senderId,
          ),
          duplicate: true,
        };
      }
    }

    const recipientViewing = this.isViewingConversation(
      recipientId,
      conversation._id.toString(),
    );
    let status = MessageStatus.SENT;
    const recipientOnline = this.notificationsGateway.isUserOnline(recipientId);
    if (recipientViewing) {
      status = MessageStatus.SEEN;
    } else if (recipientOnline) {
      status = MessageStatus.DELIVERED;
    }

    const created = await this.messageModel.create({
      conversationId: conversation._id,
      senderId: new Types.ObjectId(input.senderId),
      content: text,
      imageUrl,
      status,
      clientMessageId: input.clientMessageId,
    });

    conversation.lastMessageId = created._id;
    conversation.updatedAt = new Date();
    if (!recipientViewing) {
      this.bumpUnread(conversation, recipientId);
    }
    await conversation.save();

    const messageDto = this.toMessageDto(created);
    const payload = {
      message: messageDto,
      conversationId: conversation._id.toString(),
    };

    this.notificationsGateway.emitToUsers(
      [input.senderId, recipientId],
      'chat:message',
      payload,
    );

    if (status !== MessageStatus.SENT) {
      this.notificationsGateway.emitToUsers(
        [input.senderId],
        'chat:status',
        {
          conversationId: conversation._id.toString(),
          messageId: messageDto.id,
          status,
        },
      );
    }

    return {
      message: messageDto,
      conversation: await this.toConversationDto(conversation, input.senderId),
      duplicate: false,
    };
  }

  /** D17=B: explicit client ack marks messages seen */
  async acknowledgeSeen(
    userId: string,
    conversationId: string,
    upToMessageId?: string,
  ) {
    const conversation = await this.requireParticipant(userId, conversationId);
    const otherId = conversation.participants
      .map((p) => p.toString())
      .find((id) => id !== userId)!;

    const filter: Record<string, unknown> = {
      conversationId: conversation._id,
      senderId: new Types.ObjectId(otherId),
      status: { $ne: MessageStatus.SEEN },
    };
    if (upToMessageId && Types.ObjectId.isValid(upToMessageId)) {
      const upTo = await this.messageModel.findById(upToMessageId).exec();
      if (upTo) {
        filter.createdAt = { $lte: upTo.createdAt };
      }
    }

    const toUpdate = await this.messageModel.find(filter).exec();
    if (toUpdate.length === 0) {
      this.resetUnread(conversation, userId);
      await conversation.save();
      return { updated: 0, messageIds: [] as string[] };
    }

    const ids = toUpdate.map((m) => m._id);
    await this.messageModel
      .updateMany(
        { _id: { $in: ids } },
        { $set: { status: MessageStatus.SEEN } },
      )
      .exec();

    this.resetUnread(conversation, userId);
    await conversation.save();

    const messageIds = ids.map((id) => id.toString());
    this.notificationsGateway.emitToUsers([otherId, userId], 'chat:status', {
      conversationId,
      messageIds,
      status: MessageStatus.SEEN,
    });

    return { updated: messageIds.length, messageIds };
  }

  async syncSince(userId: string, sinceIso?: string) {
    const since = sinceIso ? new Date(sinceIso) : new Date(0);
    if (Number.isNaN(since.getTime())) {
      throw new BadRequestException('Invalid since timestamp.');
    }
    const uid = new Types.ObjectId(userId);
    const conversations = await this.conversationModel
      .find({ participants: uid })
      .exec();
    const conversationIds = conversations.map((c) => c._id);
    const messages = await this.messageModel
      .find({
        conversationId: { $in: conversationIds },
        createdAt: { $gt: since },
      })
      .sort({ createdAt: 1 })
      .limit(200)
      .exec();

    return {
      messages: messages.map((m) => this.toMessageDto(m)),
      conversations: await Promise.all(
        conversations.map((c) => this.toConversationDto(c, userId)),
      ),
    };
  }

  async getOtherParticipantId(userId: string, conversationId: string) {
    const conversation = await this.requireParticipant(userId, conversationId);
    return conversation.participants
      .map((p) => p.toString())
      .find((id) => id !== userId)!;
  }

  async emitPresenceToFriends(userId: string, status: 'online' | 'offline') {
    const friendIds = await this.friendsService.getFriendIds(userId);
    this.notificationsGateway.emitToUsers(friendIds, 'presence:update', {
      userId,
      status,
    });
  }

  private async findOrCreateConversationDoc(userA: string, userB: string) {
    const pairKey = this.pairKeyFor(userA, userB);
    const sorted = pairKey
      .split(':')
      .map((id) => new Types.ObjectId(id));

    let conversation = await this.conversationModel.findOne({ pairKey }).exec();
    if (!conversation) {
      conversation = await this.conversationModel
        .findOne({ participants: sorted })
        .exec();
    }
    if (conversation) {
      if (!conversation.pairKey) {
        conversation.pairKey = pairKey;
        await conversation.save();
      }
      return conversation;
    }

    try {
      conversation = await this.conversationModel.create({
        participants: sorted,
        pairKey,
        participantStates: sorted.map((id) => ({
          userId: id,
          unreadCount: 0,
        })),
      });
      return conversation;
    } catch {
      conversation = await this.conversationModel.findOne({ pairKey }).exec();
      if (!conversation) {
        throw new BadRequestException('Could not create conversation.');
      }
      return conversation;
    }
  }

  private async requireParticipant(userId: string, conversationId: string) {
    if (!Types.ObjectId.isValid(conversationId)) {
      throw new BadRequestException('Invalid conversation id.');
    }
    const conversation = await this.conversationModel
      .findById(conversationId)
      .exec();
    if (!conversation) {
      throw new NotFoundException('Conversation not found.');
    }
    const isParticipant = conversation.participants.some(
      (p) => p.toString() === userId,
    );
    if (!isParticipant) {
      throw new ForbiddenException(
        'You are not a participant in this conversation.',
      );
    }
    return conversation;
  }

  private bumpUnread(conversation: ConversationDocument, recipientId: string) {
    let state = conversation.participantStates.find(
      (s) => s.userId.toString() === recipientId,
    );
    if (!state) {
      conversation.participantStates.push({
        userId: new Types.ObjectId(recipientId),
        unreadCount: 1,
      });
      return;
    }
    state.unreadCount = Math.max(0, state.unreadCount || 0) + 1;
  }

  private resetUnread(conversation: ConversationDocument, userId: string) {
    let state = conversation.participantStates.find(
      (s) => s.userId.toString() === userId,
    );
    if (!state) {
      conversation.participantStates.push({
        userId: new Types.ObjectId(userId),
        unreadCount: 0,
        lastReadAt: new Date(),
      });
      return;
    }
    state.unreadCount = 0;
    state.lastReadAt = new Date();
  }

  private async assertChatContentAllowed(text: string, imageUrl?: string) {
    if (text) {
      const decision = await this.moderationService.evaluateForPublish({
        contentType: 'comment',
        text,
      });
      if (decision.outcome === 'REJECT') {
        throw new BadRequestException(decision.message);
      }
      if (decision.outcome === 'HOLD_PENDING') {
        throw new BadRequestException(
          'Your message is under review and could not be sent yet.',
        );
      }
    }

    if (imageUrl) {
      const decision = await this.moderationService.evaluateForPublish({
        contentType: 'image',
        mediaUrls: [imageUrl],
      });
      if (decision.outcome === 'REJECT') {
        throw new BadRequestException(decision.message);
      }
      if (decision.outcome === 'HOLD_PENDING') {
        throw new BadRequestException(
          'Your image is under review and could not be sent yet.',
        );
      }
    }
  }

  private async toConversationDto(
    conversation: ConversationDocument,
    viewerId: string,
  ) {
    const otherId = conversation.participants
      .map((p) => p.toString())
      .find((id) => id !== viewerId)!;
    const other = await this.usersService.findById(otherId);
    const myState = conversation.participantStates.find(
      (s) => s.userId.toString() === viewerId,
    );
    let lastMessage = null;
    if (conversation.lastMessageId) {
      const msg = await this.messageModel
        .findById(conversation.lastMessageId)
        .exec();
      if (msg) lastMessage = this.toMessageDto(msg);
    }

    return {
      id: conversation._id.toString(),
      participants: conversation.participants.map((p) => p.toString()),
      otherUser: other ? this.usersService.toPublicUser(other) : null,
      lastMessage,
      unreadCount: myState?.unreadCount ?? 0,
      lastReadAt: myState?.lastReadAt ?? null,
      updatedAt: conversation.updatedAt,
      createdAt: conversation.createdAt,
      otherOnline: this.notificationsGateway.isUserOnline(otherId),
    };
  }

  private toMessageDto(message: MessageDocument) {
    return {
      id: message._id.toString(),
      conversationId: message.conversationId.toString(),
      senderId: message.senderId.toString(),
      content: message.content,
      imageUrl: message.imageUrl ?? null,
      status: message.status,
      clientMessageId: message.clientMessageId ?? null,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
    };
  }
}
