import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CHAT_IMAGE_MAX_BYTES,
  CHAT_IMAGE_MIME_TYPES,
  CHAT_TEXT_MAX_LENGTH,
  CHAT_AUDIO_MAX_BYTES,
  CHAT_AUDIO_MAX_DURATION_SECONDS,
  CHAT_AUDIO_MIME_TYPES,
  CHAT_VIDEO_MAX_BYTES,
  CHAT_VIDEO_MAX_DURATION_SECONDS,
  CHAT_VIDEO_MIME_TYPES,
} from '../../common/constants/content.constants';
import { readMp4DurationSeconds } from '../stories/mp4-duration';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import {
  Conversation,
  ConversationDocument,
  PAIR_KEY_INDEX,
} from './schemas/conversation.schema';
import {
  Message,
  MessageDocument,
  MessageStatus,
} from './schemas/message.schema';

@Injectable()
export class ChatService implements OnModuleInit {
  private readonly logger = new Logger(ChatService.name);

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

    await this.mergeDuplicateConversations();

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
    await this.ensurePairKeyIndex();
  }

  /**
   * Mongoose only builds indexes at startup, so clearing the database while the API runs loses
   * this one, and two simultaneous "open chat" requests could then each create a conversation.
   * Does nothing when the index already exists.
   */
  private async ensurePairKeyIndex() {
    try {
      await this.conversationModel.collection.createIndex(...PAIR_KEY_INDEX);
    } catch (error) {
      this.logger.error(
        `Conversation pair index is missing, duplicate chats are possible: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Joins conversations stored twice for the same pair into the oldest one, keeping all messages. */
  private async mergeDuplicateConversations() {
    const groups = await this.conversationModel.aggregate<{
      ids: Types.ObjectId[];
    }>([
      { $match: { participants: { $size: 2 } } },
      { $sort: { createdAt: 1, _id: 1 } },
      { $group: { _id: '$participants', ids: { $push: '$_id' } } },
      { $match: { 'ids.1': { $exists: true } } },
    ]);
    for (const { ids } of groups) {
      const copies = await this.conversationModel
        .find({ _id: { $in: ids } })
        .sort({ createdAt: 1, _id: 1 })
        .exec();
      const [keep, ...extra] = copies;
      if (!extra.length) continue;
      const extraIds = extra.map((copy) => copy._id);

      // Messages move first: if anything fails, nothing has been deleted yet.
      await this.messageModel
        .updateMany(
          { conversationId: { $in: extraIds } },
          { $set: { conversationId: keep._id } },
          { timestamps: false },
        )
        .exec();
      const last = await this.messageModel
        .findOne({ conversationId: keep._id })
        .sort({ createdAt: -1 })
        .exec();
      const participantStates = keep.participants.map((userId) => {
        const states = copies.flatMap((copy) =>
          copy.participantStates.filter((s) => s.userId.equals(userId)),
        );
        const reads = states.flatMap((s) => (s.lastReadAt ? [+s.lastReadAt] : []));
        return {
          userId,
          unreadCount: states.reduce((sum, s) => sum + (s.unreadCount || 0), 0),
          ...(reads.length ? { lastReadAt: new Date(Math.max(...reads)) } : {}),
        };
      });
      await this.conversationModel
        .updateOne(
          { _id: keep._id },
          {
            $set: {
              participantStates,
              updatedAt: new Date(
                Math.max(...copies.map((copy) => +(copy.updatedAt ?? 0))),
              ),
              ...(last ? { lastMessageId: last._id } : {}),
            },
          },
          { timestamps: false },
        )
        .exec();
      await this.conversationModel
        .deleteMany({ _id: { $in: extraIds } })
        .exec();
      this.logger.log(
        `Merged ${extra.length} duplicate conversation(s) into ${keep._id.toString()}.`,
      );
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

  /** People search inside Messages: any active registered user, matched by name or email. */
  async searchFriends(userId: string, query: string) {
    const trimmed = (query || '').trim();
    if (!trimmed) return { users: [] };

    const users = await this.usersService.searchByNameOrEmail(trimmed, userId, 20);
    return { users: users.map((user) => this.usersService.toPublicUser(user)) };
  }

  async getOrCreateConversation(userId: string, friendId: string) {
    if (!Types.ObjectId.isValid(friendId)) {
      throw new BadRequestException('Invalid friend id.');
    }
    if (userId === friendId) {
      throw new BadRequestException('You cannot chat with yourself.');
    }
    await this.requireRegisteredUser(friendId);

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
    const conversation =     await this.requireParticipant(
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

  async uploadChatVideo(userId: string, file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('A video file is required.');
    }
    const mime = file.mimetype || '';
    if (!(CHAT_VIDEO_MIME_TYPES as readonly string[]).includes(mime)) {
      throw new BadRequestException(
        'Use an MP4 video up to 30 seconds and 10MB.',
      );
    }
    if (file.size > CHAT_VIDEO_MAX_BYTES) {
      throw new BadRequestException('Video exceeds 10MB limit.');
    }
    const duration = readMp4DurationSeconds(file.buffer);
    if (duration === null || !Number.isFinite(duration) || duration <= 0) {
      throw new BadRequestException(
        'Could not read the video duration. Use an MP4 up to 30 seconds.',
      );
    }
    if (duration > CHAT_VIDEO_MAX_DURATION_SECONDS) {
      throw new BadRequestException(
        `Video cannot exceed ${CHAT_VIDEO_MAX_DURATION_SECONDS} seconds.`,
      );
    }
    const [stored] = await this.mediaService.saveUploads([file], {
      allowImages: false,
      allowVideo: true,
      videoMimeTypes: CHAT_VIDEO_MIME_TYPES,
      videoMaxBytes: CHAT_VIDEO_MAX_BYTES,
    });
    return { videoUrl: stored.url, uploaderId: userId };
  }

  async uploadChatAudio(
    userId: string,
    file?: Express.Multer.File,
    durationSeconds?: number,
  ) {
    if (!file) {
      throw new BadRequestException('An audio file is required.');
    }
    const mime = this.shareableAudioMime(file);
    if (!mime) {
      throw new BadRequestException(
        'Use an MP3, M4A, WAV, OGG, AAC, or WEBM file up to 60 seconds and 10MB.',
      );
    }
    file.mimetype = mime;
    if (file.size > CHAT_AUDIO_MAX_BYTES) {
      throw new BadRequestException('Audio exceeds 10MB limit.');
    }
    if (
      durationSeconds === undefined ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0
    ) {
      throw new BadRequestException(
        'Could not read the audio duration. Use audio up to 60 seconds.',
      );
    }
    if (durationSeconds > CHAT_AUDIO_MAX_DURATION_SECONDS) {
      throw new BadRequestException(
        `Audio cannot exceed ${CHAT_AUDIO_MAX_DURATION_SECONDS} seconds.`,
      );
    }
    const [stored] = await this.mediaService.saveUploads([file], {
      allowImages: false,
      allowVideo: false,
      allowAudio: true,
      audioMimeTypes: CHAT_AUDIO_MIME_TYPES,
      audioMaxBytes: CHAT_AUDIO_MAX_BYTES,
    });
    return { audioUrl: stored.url, uploaderId: userId };
  }

  /** Computer files often arrive with an empty or generic MIME type. */
  private shareableAudioMime(file: Express.Multer.File): string | null {
    const raw = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    if ((CHAT_AUDIO_MIME_TYPES as readonly string[]).includes(raw)) return raw;
    const ext = (file.originalname || '').split('.').pop()?.toLowerCase() || '';
    const fromExt: Record<string, string> = {
      mp3: 'audio/mpeg',
      mpeg: 'audio/mpeg',
      m4a: 'audio/mp4',
      mp4: 'audio/mp4',
      wav: 'audio/wav',
      ogg: 'audio/ogg',
      aac: 'audio/aac',
      webm: 'audio/webm',
    };
    const mapped = fromExt[ext];
    if (mapped && (CHAT_AUDIO_MIME_TYPES as readonly string[]).includes(mapped)) {
      return mapped;
    }
    return null;
  }

  /**
   * Socket primary send path (D10=A).
   * Private messages are not moderated: that is for posts, reels, stories and comments.
   */
  async sendMessage(input: {
    senderId: string;
    recipientId?: string;
    conversationId?: string;
    content?: string;
    imageUrl?: string;
    videoUrl?: string;
    audioUrl?: string;
    clientMessageId?: string;
  }) {
    const text = (input.content || '').trim();
    const imageUrl = (input.imageUrl || '').trim() || undefined;
    const videoUrl = (input.videoUrl || '').trim() || undefined;
    const audioUrl = (input.audioUrl || '').trim() || undefined;

    if (!text && !imageUrl && !videoUrl && !audioUrl) {
      throw new BadRequestException('Message cannot be empty.');
    }
    if (text.length > CHAT_TEXT_MAX_LENGTH) {
      throw new BadRequestException(
        `Message cannot exceed ${CHAT_TEXT_MAX_LENGTH} characters.`,
      );
    }

    let conversation: ConversationDocument;
    let recipientId: string;

    if (input.conversationId) {
      conversation =       await this.requireParticipant(
        input.senderId,
        input.conversationId,
      );
      recipientId = conversation.participants
        .map((p) => p.toString())
        .find((id) => id !== input.senderId)!;
    } else if (input.recipientId) {
      await this.requireRegisteredUser(input.recipientId);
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
      videoUrl,
      audioUrl,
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
      deletedAt: null,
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
    const stored = await this.conversationModel
      .find({ participants: uid })
      .exec();
    const friendIds = new Set(await this.friendsService.getFriendIds(userId));
    const conversations = stored.filter((conversation) => {
      const otherId = this.otherParticipantIdOf(conversation, userId);
      return !!otherId && friendIds.has(otherId);
    });
    const conversationIds = conversations.map((c) => c._id);
    const messages = await this.messageModel
      .find({
        conversationId: { $in: conversationIds },
        $or: [{ createdAt: { $gt: since } }, { updatedAt: { $gt: since } }],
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
    return this.otherParticipantIdOf(conversation, userId)!;
  }

  private otherParticipantIdOf(
    conversation: ConversationDocument,
    userId: string,
  ): string | undefined {
    return conversation.participants
      .map((participant) => participant.toString())
      .find((id) => id !== userId);
  }

  private async requireRegisteredUser(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user id.');
    }
    const user = await this.usersService.findById(userId);
    if (!user || user.isActive === false) {
      throw new NotFoundException('User not found.');
    }
    return user;
  }

  async emitPresenceToFriends(userId: string, status: 'online' | 'offline') {
    const friendIds = await this.friendsService.getFriendIds(userId);
    this.notificationsGateway.emitToUsers(friendIds, 'presence:update', {
      userId,
      status,
    });
  }

  private async findOrCreateConversationDoc(userA: string, userB: string) {
    // The same id can be written in different ways (e.g. upper case), so compare the real ids.
    const [idA, idB] = [userA, userB].map((id) =>
      new Types.ObjectId(id).toString(),
    );
    if (idA === idB) {
      throw new BadRequestException('You cannot chat with yourself.');
    }
    const pairKey = this.pairKeyFor(idA, idB);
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

    await this.ensurePairKeyIndex();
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

  async editMessage(userId: string, messageId: string, content?: string) {
    const { message, conversation } = await this.requireOwnedMessage(
      userId,
      messageId,
    );
    if (message.callLog?.callId) {
      throw new BadRequestException('Call records cannot be edited.');
    }
    const hasMedia = Boolean(
      message.imageUrl || message.videoUrl || message.audioUrl,
    );
    const hadText = Boolean((message.content || '').trim());
    if (!hadText) {
      throw new BadRequestException('This message cannot be edited.');
    }
    const text = (content || '').trim();
    if (!hasMedia && !text) {
      throw new BadRequestException('Message cannot be empty.');
    }
    if (text.length > CHAT_TEXT_MAX_LENGTH) {
      throw new BadRequestException(
        `Message cannot exceed ${CHAT_TEXT_MAX_LENGTH} characters.`,
      );
    }
    message.content = text;
    message.editedAt = new Date();
    await message.save();

    const messageDto = this.toMessageDto(message);
    const otherId = this.otherParticipantIdOf(conversation, userId);
    this.notificationsGateway.emitToUsers(
      [userId, otherId].filter((id): id is string => Boolean(id)),
      'chat:message-updated',
      {
        message: messageDto,
        conversationId: conversation._id.toString(),
      },
    );
    return { message: messageDto };
  }

  async deleteMessage(userId: string, messageId: string) {
    const { message, conversation } = await this.requireOwnedMessage(
      userId,
      messageId,
    );
    message.deletedAt = new Date();
    await message.save();

    const otherId = this.otherParticipantIdOf(conversation, userId);
    if (otherId && message.status !== MessageStatus.SEEN) {
      const state = conversation.participantStates.find(
        (item) => item.userId.toString() === otherId,
      );
      if (state) {
        state.unreadCount = Math.max(0, (state.unreadCount || 0) - 1);
      }
    }
    await conversation.save();

    const messageDto = this.toMessageDto(message);
    const isLast = conversation.lastMessageId?.toString() === message._id.toString();
    const storedLast =
      !isLast && conversation.lastMessageId
        ? await this.messageModel.findById(conversation.lastMessageId).exec()
        : null;
    const lastMessage = isLast
      ? messageDto
      : storedLast
        ? this.toMessageDto(storedLast)
        : null;
    const unreadByUser: Record<string, number> = {};
    for (const state of conversation.participantStates) {
      unreadByUser[state.userId.toString()] = Math.max(0, state.unreadCount || 0);
    }
    const payload = {
      conversationId: conversation._id.toString(),
      messageId: message._id.toString(),
      message: messageDto,
      lastMessage,
      unreadByUser,
    };
    this.notificationsGateway.emitToUsers(
      [userId, otherId].filter((id): id is string => Boolean(id)),
      'chat:message-deleted',
      payload,
    );
    return payload;
  }

  private async requireOwnedMessage(userId: string, messageId: string) {
    if (!Types.ObjectId.isValid(messageId)) {
      throw new BadRequestException('Invalid message id.');
    }
    const message = await this.messageModel.findById(messageId).exec();
    if (!message || message.deletedAt) {
      throw new NotFoundException('Message not found.');
    }
    const conversation =     await this.requireParticipant(
      userId,
      message.conversationId.toString(),
    );
    if (message.senderId.toString() !== userId) {
      throw new ForbiddenException('You can only change your own messages.');
    }
    return { message, conversation };
  }

  /** One call log per call id, visible in the shared conversation. */
  async recordCallLog(input: {
    conversationId: string;
    callerId: string;
    callId: string;
    outcome: string;
    durationSeconds?: number;
  }) {
    const clientMessageId = `call:${input.callId}`;
    const existing = await this.messageModel
      .findOne({ clientMessageId })
      .exec();
    if (existing) return this.toMessageDto(existing);

    const conversation = await this.conversationModel
      .findById(input.conversationId)
      .exec();
    if (!conversation) return null;

    const minutes = Math.floor(Math.max(0, input.durationSeconds || 0) / 60);
    const seconds = Math.max(0, Math.round(input.durationSeconds || 0)) % 60;
    const clock = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    const content =
      input.outcome === 'completed' || input.outcome === 'disconnected'
        ? `Audio call • ${clock}`
        : input.outcome === 'declined'
          ? 'Audio call declined'
          : input.outcome === 'cancelled'
            ? 'Audio call cancelled'
            : input.outcome === 'no-answer'
              ? 'No answer'
              : 'Audio call';

    let created;
    try {
      created = await this.messageModel.create({
        conversationId: conversation._id,
        senderId: new Types.ObjectId(input.callerId),
        content,
        status: MessageStatus.SENT,
        clientMessageId,
        callLog: {
          callId: input.callId,
          callerId: input.callerId,
          outcome: input.outcome,
          durationSeconds: input.durationSeconds,
        },
      });
    } catch {
      const raced = await this.messageModel.findOne({ clientMessageId }).exec();
      return raced ? this.toMessageDto(raced) : null;
    }

    conversation.lastMessageId = created._id;
    const recipientId = conversation.participants
      .map((id) => id.toString())
      .find((id) => id !== input.callerId);
    if (recipientId) {
      const viewing = this.isViewingConversation(
        recipientId,
        conversation._id.toString(),
      );
      if (viewing) {
        created.status = MessageStatus.SEEN;
      } else {
        this.bumpUnread(conversation, recipientId);
        created.status = this.notificationsGateway.isUserOnline(recipientId)
          ? MessageStatus.DELIVERED
          : MessageStatus.SENT;
      }
      await created.save();
    }
    await conversation.save();

    const messageDto = this.toMessageDto(created);
    this.notificationsGateway.emitToUsers(
      conversation.participants.map((id) => id.toString()),
      'chat:message',
      {
        message: messageDto,
        conversationId: conversation._id.toString(),
      },
    );
    return messageDto;
  }

  private toMessageDto(message: MessageDocument) {
    const deleted = Boolean(message.deletedAt);
    return {
      id: message._id.toString(),
      conversationId: message.conversationId.toString(),
      senderId: message.senderId.toString(),
      content: deleted ? '' : message.content,
      imageUrl: deleted ? null : (message.imageUrl ?? null),
      videoUrl: deleted ? null : (message.videoUrl ?? null),
      audioUrl: deleted ? null : (message.audioUrl ?? null),
      callLog: deleted ? null : (message.callLog ?? null),
      status: message.status,
      clientMessageId: message.clientMessageId ?? null,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
      deleted,
    };
  }
}
