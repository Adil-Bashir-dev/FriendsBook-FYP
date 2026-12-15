import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { NotificationsService } from '../notifications/notifications.service';
import { Story } from '../stories/schemas/story.schema';
import { UsersService } from '../users/users.service';
import { FriendsService } from './friends.service';
import { Follow } from './schemas/follow.schema';
import {
  FriendRequest,
  FriendRequestStatus,
} from './schemas/friend-request.schema';

describe('FriendsService', () => {
  let service: FriendsService;

  const senderId = new Types.ObjectId().toString();
  const receiverId = new Types.ObjectId().toString();

  let friendRequestModel: {
    create: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
    findById: jest.Mock;
    deleteOne: jest.Mock;
    countDocuments: jest.Mock;
    updateMany: jest.Mock;
  };
  let followModel: {
    create: jest.Mock;
    deleteOne: jest.Mock;
    find: jest.Mock;
    countDocuments: jest.Mock;
  };
  let usersService: {
    findById: jest.Mock;
    findByIds: jest.Mock;
    toPublicUser: jest.Mock;
  };
  let notificationsService: {
    createNotification: jest.Mock;
    removeFriendshipPairNotifications: jest.Mock;
  };
  let storyModel: { updateMany: jest.Mock };

  beforeEach(async () => {
    friendRequestModel = {
      create: jest.fn(),
      findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
        exec: jest.fn().mockResolvedValue([]),
      }),
      findById: jest.fn(),
      deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
      countDocuments: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
      updateMany: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
    };

    followModel = {
      create: jest.fn(),
      deleteOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({ deletedCount: 1 }) }),
      find: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      countDocuments: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
    };

    usersService = {
      findById: jest.fn().mockImplementation(async (id: string) => ({
        _id: new Types.ObjectId(id),
        fullName: id === senderId ? 'Sender' : 'Receiver',
        email: `${id}@example.com`,
        isActive: true,
        profileVisibility: 'public',
      })),
      findByIds: jest.fn().mockResolvedValue([]),
      toPublicUser: jest.fn().mockImplementation((u) => ({
        id: u._id.toString(),
        fullName: u.fullName,
        email: u.email,
      })),
    };

    notificationsService = {
      createNotification: jest.fn().mockResolvedValue({ id: 'n1' }),
      markIncomingFriendRequestHandled: jest.fn().mockResolvedValue(undefined),
      removeFriendshipPairNotifications: jest.fn().mockResolvedValue(undefined),
    };
    storyModel = {
      updateMany: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FriendsService,
        { provide: getModelToken(FriendRequest.name), useValue: friendRequestModel },
        { provide: getModelToken(Follow.name), useValue: followModel },
        { provide: getModelToken(Story.name), useValue: storyModel },
        { provide: UsersService, useValue: usersService },
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();

    service = module.get(FriendsService);
  });

  it('rejects self friend request', async () => {
    await expect(service.sendRequest(senderId, senderId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects duplicate pending friend request', async () => {
    friendRequestModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        status: FriendRequestStatus.PENDING,
      }),
    });

    await expect(service.sendRequest(senderId, receiverId)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('sends a friend request when valid', async () => {
    const created = {
      _id: new Types.ObjectId(),
      senderId: new Types.ObjectId(senderId),
      receiverId: new Types.ObjectId(receiverId),
      status: FriendRequestStatus.PENDING,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 1000),
    };
    friendRequestModel.create.mockResolvedValue(created);

    const result = await service.sendRequest(senderId, receiverId);
    expect(result.message).toBe('Friend request sent.');
    expect(friendRequestModel.create).toHaveBeenCalled();
    expect(notificationsService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: receiverId,
        actorId: senderId,
        type: 'friend_request',
      }),
    );
  });

  it('allows only recipient to accept', async () => {
    const requestId = new Types.ObjectId().toString();
    friendRequestModel.findById = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(requestId),
        senderId: new Types.ObjectId(senderId),
        receiverId: new Types.ObjectId(receiverId),
        status: FriendRequestStatus.PENDING,
        expiresAt: new Date(Date.now() + 60_000),
        save: jest.fn(),
      }),
    });

    await expect(service.acceptRequest(senderId, requestId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('accepts a pending request as recipient', async () => {
    const requestId = new Types.ObjectId().toString();
    const save = jest.fn().mockResolvedValue(undefined);
    const requestDoc = {
      _id: new Types.ObjectId(requestId),
      senderId: new Types.ObjectId(senderId),
      receiverId: new Types.ObjectId(receiverId),
      status: FriendRequestStatus.PENDING,
      expiresAt: new Date(Date.now() + 60_000),
      respondedAt: undefined as Date | undefined,
      save,
    };
    friendRequestModel.findById = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(requestDoc),
    });

    const result = await service.acceptRequest(receiverId, requestId);
    expect(result.message).toBe('Friend request accepted.');
    expect(notificationsService.markIncomingFriendRequestHandled).toHaveBeenCalledWith(
      requestId,
    );
    expect(requestDoc.status).toBe(FriendRequestStatus.ACCEPTED);
    expect(save).toHaveBeenCalled();
    expect(notificationsService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: senderId,
        actorId: receiverId,
        type: 'friend_accept',
      }),
    );
  });

  it('deletes request on reject (UC-6.1)', async () => {
    const requestId = new Types.ObjectId().toString();
    friendRequestModel.findById = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(requestId),
        senderId: new Types.ObjectId(senderId),
        receiverId: new Types.ObjectId(receiverId),
        status: FriendRequestStatus.PENDING,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    });

    const result = await service.rejectRequest(receiverId, requestId);
    expect(result.message).toBe('Friend request declined.');
    expect(notificationsService.markIncomingFriendRequestHandled).toHaveBeenCalledWith(
      requestId,
    );
    expect(notificationsService.createNotification).toHaveBeenCalled();
    expect(friendRequestModel.deleteOne).toHaveBeenCalled();
    const notifyOrder =
      notificationsService.createNotification.mock.invocationCallOrder[0];
    const deleteOrder = friendRequestModel.deleteOne.mock.invocationCallOrder[0];
    expect(notifyOrder).toBeLessThan(deleteOrder);
  });

  it('follows a user', async () => {
    followModel.create.mockResolvedValue({ _id: new Types.ObjectId() });
    const result = await service.follow(senderId, receiverId);
    expect(result.message).toBe('Now following user.');
    expect(notificationsService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: receiverId,
        actorId: senderId,
        type: 'follow',
      }),
    );
  });

  it('does not notify on unfollow', async () => {
    await service.unfollow(senderId, receiverId);
    expect(notificationsService.createNotification).not.toHaveBeenCalled();
  });

  it('removes an accepted friendship without deleting follows', async () => {
    const friendship = {
      _id: new Types.ObjectId(),
      senderId: new Types.ObjectId(senderId),
      receiverId: new Types.ObjectId(receiverId),
      status: FriendRequestStatus.ACCEPTED,
    };
    friendRequestModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(friendship),
    });

    const result = await service.unfriend(senderId, receiverId);

    expect(result.message).toBe('Friend removed.');
    expect(friendRequestModel.deleteOne).toHaveBeenCalledWith({
      _id: friendship._id,
    });
    expect(notificationsService.removeFriendshipPairNotifications).toHaveBeenCalledWith(
      senderId,
      receiverId,
    );
    expect(storyModel.updateMany).toHaveBeenCalledTimes(2);
    expect(followModel.deleteOne).not.toHaveBeenCalled();
  });

  it('rejects unfriend when no friendship exists', async () => {
    friendRequestModel.findOne.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(service.unfriend(senderId, receiverId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects self follow', async () => {
    await expect(service.follow(senderId, senderId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
