import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import { ChatService } from './chat.service';
import { Conversation } from './schemas/conversation.schema';
import { Message, MessageStatus } from './schemas/message.schema';

describe('ChatService', () => {
  let service: ChatService;
  const userA = new Types.ObjectId().toString();
  const userB = new Types.ObjectId().toString();
  const userC = new Types.ObjectId().toString();

  let conversationModel: {
    find: jest.Mock;
    findOne: jest.Mock;
    findById: jest.Mock;
    create: jest.Mock;
    collection: { createIndex: jest.Mock };
  };
  let messageModel: {
    create: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    findById: jest.Mock;
    updateMany: jest.Mock;
  };
  let friendsService: { areFriends: jest.Mock; getFriendIds: jest.Mock };
  let notificationsGateway: {
    isUserOnline: jest.Mock;
    emitToUsers: jest.Mock;
  };
  let usersService: {
    findById: jest.Mock;
    findByIds: jest.Mock;
    searchByNameOrEmail: jest.Mock;
    toPublicUser: jest.Mock;
  };
  let mediaService: { saveUploads: jest.Mock };

  beforeEach(async () => {
    conversationModel = {
      find: jest.fn(),
      findOne: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      collection: { createIndex: jest.fn().mockResolvedValue('ok') },
    };
    messageModel = {
      create: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
      findById: jest.fn(),
      updateMany: jest.fn().mockReturnValue({ exec: jest.fn() }),
    };
    friendsService = {
      areFriends: jest.fn().mockResolvedValue(true),
      getFriendIds: jest.fn().mockResolvedValue([userB]),
    };
    notificationsGateway = {
      isUserOnline: jest.fn().mockReturnValue(true),
      emitToUsers: jest.fn(),
    };
    mediaService = {
      saveUploads: jest.fn().mockResolvedValue([
        {
          url: 'http://localhost:3000/uploads/clip.mp4',
          mimeType: 'video/mp4',
          size: 100,
          kind: 'video',
        },
      ]),
    };
    usersService = {
      findById: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(userA),
        fullName: 'Alice',
      }),
      findByIds: jest.fn().mockResolvedValue([]),
      searchByNameOrEmail: jest.fn().mockResolvedValue([]),
      toPublicUser: jest.fn().mockImplementation((u) => ({
        id: u._id.toString(),
        fullName: u.fullName,
      })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: getModelToken(Conversation.name), useValue: conversationModel },
        { provide: getModelToken(Message.name), useValue: messageModel },
        { provide: FriendsService, useValue: friendsService },
        { provide: UsersService, useValue: usersService },
        { provide: MediaService, useValue: mediaService },
        { provide: NotificationsGateway, useValue: notificationsGateway },
      ],
    }).compile();

    service = module.get(ChatService);
  });

  it('opens one conversation when the same chat is requested twice at once', async () => {
    let stored: any = null;
    let hasIndex = false;
    conversationModel.collection.createIndex.mockImplementation(async () => {
      hasIndex = true;
    });
    conversationModel.findOne.mockImplementation(() => ({
      exec: async () => stored,
    }));
    const created: any[] = [];
    conversationModel.create.mockImplementation(async (doc: any) => {
      if (hasIndex && stored) throw Object.assign(new Error('dup'), { code: 11000 });
      // Both requests looked before either one saved.
      stored = { _id: new Types.ObjectId(), ...doc };
      created.push(stored);
      return stored;
    });

    const [first, second] = await Promise.all([
      service.getOrCreateConversation(userA, userB),
      service.getOrCreateConversation(userA, userB),
    ]);

    expect(conversationModel.create).toHaveBeenCalledTimes(2);
    expect(created).toHaveLength(1);
    expect(second.conversation.id).toBe(first.conversation.id);
    expect(new Set(first.conversation.participants)).toEqual(
      new Set([userA, userB]),
    );
  });

  it('never opens a chat with yourself, however the id is written', async () => {
    await expect(
      service.getOrCreateConversation(userA, userA.toUpperCase()),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.sendMessage({ senderId: userA, recipientId: userA, content: 'hi' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(conversationModel.create).not.toHaveBeenCalled();
  });

  it('rejects empty messages', async () => {
    await expect(
      service.sendMessage({ senderId: userA, recipientId: userB, content: '  ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a message to an unknown user', async () => {
    usersService.findById.mockResolvedValueOnce(null);
    await expect(
      service.sendMessage({
        senderId: userA,
        recipientId: userC,
        content: 'hi',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sends message, delivers when online, and notifies when not viewing (D2/D9)', async () => {
    const sorted = [userA, userB]
      .map((id) => new Types.ObjectId(id))
      .sort((a, b) => a.toString().localeCompare(b.toString()));
    const convo = {
      _id: new Types.ObjectId(),
      participants: sorted,
      participantStates: sorted.map((id) => ({
        userId: id,
        unreadCount: 0,
      })),
      save: jest.fn().mockResolvedValue(undefined),
    };
    conversationModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(convo),
    });
    const msgId = new Types.ObjectId();
    messageModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    messageModel.create.mockResolvedValue({
      _id: msgId,
      conversationId: convo._id,
      senderId: new Types.ObjectId(userA),
      content: 'hello',
      status: MessageStatus.DELIVERED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    messageModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: msgId,
        conversationId: convo._id,
        senderId: new Types.ObjectId(userA),
        content: 'hello',
        status: MessageStatus.DELIVERED,
        createdAt: new Date(),
      }),
    });

    const result = await service.sendMessage({
      senderId: userA,
      recipientId: userB,
      content: 'hello',
    });

    expect(result.message.content).toBe('hello');
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledWith(
      expect.arrayContaining([userA, userB]),
      'chat:message',
      expect.any(Object),
    );
    expect(notificationsGateway.emitToUsers).not.toHaveBeenCalledWith(
      expect.anything(),
      'notification:new',
      expect.anything(),
    );
  });

  it('skips MESSAGE notification when recipient is viewing conversation (D9=B)', async () => {
    const sorted = [userA, userB]
      .map((id) => new Types.ObjectId(id))
      .sort((a, b) => a.toString().localeCompare(b.toString()));
    const convoId = new Types.ObjectId();
    const convo = {
      _id: convoId,
      participants: sorted,
      participantStates: sorted.map((id) => ({
        userId: id,
        unreadCount: 0,
      })),
      save: jest.fn().mockResolvedValue(undefined),
    };
    conversationModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(convo),
    });
    messageModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    messageModel.create.mockResolvedValue({
      _id: new Types.ObjectId(),
      conversationId: convoId,
      senderId: new Types.ObjectId(userA),
      content: 'hi',
      status: MessageStatus.DELIVERED,
      createdAt: new Date(),
    });
    messageModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    service.setActiveConversation(userB, convoId.toString());
    await service.sendMessage({
      senderId: userA,
      recipientId: userB,
      content: 'hi',
    });
    expect(
      convo.participantStates.find((state) => state.userId.toString() === userB)
        ?.unreadCount,
    ).toBe(0);

    service.clearActiveConversationForSocket(userB, 'sock-1');
    service.setActiveConversation(userB, convoId.toString(), 'sock-1');
    service.clearActiveConversationForSocket(userB, 'sock-1');
    await service.sendMessage({
      senderId: userA,
      recipientId: userB,
      content: 'hi',
    });
    expect(
      convo.participantStates.find((state) => state.userId.toString() === userB)
        ?.unreadCount,
    ).toBe(1);
  });

  it('searches registered users by the typed name', async () => {
    usersService.searchByNameOrEmail.mockResolvedValue([
      { _id: new Types.ObjectId(userB), fullName: 'Sarda' },
    ]);

    const matches = await service.searchFriends(userA, 'sard');
    expect(usersService.searchByNameOrEmail).toHaveBeenCalledWith('sard', userA, 20);
    expect(matches.users.map((user) => user.fullName)).toEqual(['Sarda']);
  });

  it('sends in an existing conversation when the users are not friends', async () => {
    const convoId = new Types.ObjectId();
    const sorted = [userA, userB].map((id) => new Types.ObjectId(id));
    conversationModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: convoId,
        participants: sorted,
        participantStates: [],
        save: jest.fn().mockResolvedValue(undefined),
      }),
    });
    messageModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    messageModel.create.mockResolvedValue({
      _id: new Types.ObjectId(),
      conversationId: convoId,
      senderId: new Types.ObjectId(userA),
      content: 'hi',
      status: MessageStatus.DELIVERED,
      createdAt: new Date(),
    });

    const result = await service.sendMessage({
      senderId: userA,
      conversationId: convoId.toString(),
      content: 'hi',
    });
    expect(result.message.content).toBe('hi');
    expect(messageModel.create).toHaveBeenCalled();
  });

  function mp4WithDuration(seconds: number) {
    const timescale = 1000;
    const duration = Math.round(seconds * timescale);
    const mvhd = Buffer.alloc(8 + 20);
    mvhd.writeUInt32BE(mvhd.length, 0);
    mvhd.write('mvhd', 4, 'latin1');
    mvhd.writeUInt32BE(timescale, 8 + 12);
    mvhd.writeUInt32BE(duration, 8 + 16);
    const moov = Buffer.alloc(8 + mvhd.length);
    moov.writeUInt32BE(moov.length, 0);
    moov.write('moov', 4, 'latin1');
    mvhd.copy(moov, 8);
    return moov;
  }

  it('rejects a chat video longer than 30 seconds before saving', async () => {
    await expect(
      service.uploadChatVideo(userA, {
        mimetype: 'video/mp4',
        originalname: 'long.mp4',
        size: 1000,
        buffer: mp4WithDuration(31),
      } as Express.Multer.File),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mediaService.saveUploads).not.toHaveBeenCalled();
  });

  it('accepts an MP4 chat video of 30 seconds', async () => {
    const result = await service.uploadChatVideo(userA, {
      mimetype: 'video/mp4',
      originalname: 'clip.mp4',
      size: 1000,
      buffer: mp4WithDuration(30),
    } as Express.Multer.File);
    expect(result.videoUrl).toContain('.mp4');
    expect(mediaService.saveUploads).toHaveBeenCalled();
  });

  it('rejects editing someone else\'s message', async () => {
    const messageId = new Types.ObjectId();
    const convoId = new Types.ObjectId();
    messageModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: messageId,
        conversationId: convoId,
        senderId: new Types.ObjectId(userB),
        content: 'hi',
      }),
    });
    conversationModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: convoId,
        participants: [new Types.ObjectId(userA), new Types.ObjectId(userB)],
        participantStates: [],
      }),
    });

    await expect(
      service.editMessage(userA, messageId.toString(), 'changed'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects editing an image that has no caption', async () => {
    const messageId = new Types.ObjectId();
    const convoId = new Types.ObjectId();
    const save = jest.fn();
    messageModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: messageId,
        conversationId: convoId,
        senderId: new Types.ObjectId(userA),
        content: '',
        imageUrl: 'http://localhost/a.jpg',
        save,
      }),
    });
    conversationModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: convoId,
        participants: [new Types.ObjectId(userA), new Types.ObjectId(userB)],
        participantStates: [],
      }),
    });

    await expect(
      service.editMessage(userA, messageId.toString(), 'caption'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(save).not.toHaveBeenCalled();
  });

  it('starts a conversation with a registered user who is not a friend', async () => {
    conversationModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    const convo = {
      _id: new Types.ObjectId(),
      participants: [new Types.ObjectId(userA), new Types.ObjectId(userC)],
      participantStates: [],
      pairKey: 'pair',
    };
    conversationModel.create.mockResolvedValue(convo);

    const result = await service.getOrCreateConversation(userA, userC);
    expect(result.conversation.id).toBe(convo._id.toString());
    expect(friendsService.areFriends).not.toHaveBeenCalled();
  });
});
