import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Story } from '../stories/schemas/story.schema';
import { User } from '../users/schemas/user.schema';
import { FriendRequest } from '../friends/schemas/friend-request.schema';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';
import {
  Notification,
  NotificationType,
} from './schemas/notification.schema';

describe('NotificationsService', () => {
  let service: NotificationsService;

  const recipientId = new Types.ObjectId().toString();
  const otherUserId = new Types.ObjectId().toString();
  const actorId = new Types.ObjectId().toString();
  const notificationId = new Types.ObjectId().toString();

  let notificationModel: {
    create: jest.Mock;
    find: jest.Mock;
    findById: jest.Mock;
    countDocuments: jest.Mock;
    updateMany: jest.Mock;
    deleteMany: jest.Mock;
  };
  let userModel: { findById: jest.Mock };
  let gateway: { emitNotificationNew: jest.Mock; emitToUsers: jest.Mock };
  let friendRequestModel: { find: jest.Mock };

  beforeEach(async () => {
    notificationModel = {
      create: jest.fn(),
      find: jest.fn(),
      findById: jest.fn(),
      countDocuments: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    };
    userModel = {
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(actorId),
          fullName: 'Actor',
          email: 'actor@example.com',
          profilePicture: null,
        }),
      }),
    };
    gateway = { emitNotificationNew: jest.fn(), emitToUsers: jest.fn() };
    friendRequestModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: getModelToken(Notification.name), useValue: notificationModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(Story.name), useValue: { find: jest.fn() } },
        { provide: getModelToken(FriendRequest.name), useValue: friendRequestModel },
        { provide: NotificationsGateway, useValue: gateway },
      ],
    }).compile();

    service = module.get(NotificationsService);
  });

  it('creates a notification and emits notification:new payload', async () => {
    const created = {
      _id: new Types.ObjectId(notificationId),
      recipientId: new Types.ObjectId(recipientId),
      actorId: new Types.ObjectId(actorId),
      type: NotificationType.FRIEND_REQUEST,
      referenceId: new Types.ObjectId(),
      message: 'Actor sent you a friend request.',
      isRead: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    notificationModel.create.mockResolvedValue(created);

    const result = await service.createNotification({
      recipientId,
      actorId,
      type: NotificationType.FRIEND_REQUEST,
      referenceId: created.referenceId.toString(),
      message: created.message,
    });

    expect(result.id).toBe(notificationId);
    expect(result.isRead).toBe(false);
    expect(gateway.emitNotificationNew).toHaveBeenCalledWith(
      recipientId,
      expect.objectContaining({ id: notificationId, type: 'friend_request' }),
    );
  });

  it('lists notifications with unread count', async () => {
    notificationModel.find
      .mockReturnValueOnce({
        exec: jest.fn().mockResolvedValue([]),
      })
      .mockReturnValueOnce({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([
              {
                _id: new Types.ObjectId(notificationId),
                recipientId: new Types.ObjectId(recipientId),
                actorId: new Types.ObjectId(actorId),
                type: NotificationType.FOLLOW,
                message: 'Actor started following you.',
                isRead: false,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
            ]),
          }),
        }),
      }),
    });
    notificationModel.countDocuments
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(1) })
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(1) });

    const result = await service.listForUser(recipientId);
    expect(result.unreadCount).toBe(1);
    expect(result.notifications).toHaveLength(1);
  });

  it('forbids marking another user notification as read', async () => {
    notificationModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(notificationId),
        recipientId: new Types.ObjectId(otherUserId),
        isRead: false,
        save: jest.fn(),
      }),
    });

    await expect(
      service.markOneRead(recipientId, notificationId),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('marks one notification as read', async () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const doc = {
      _id: new Types.ObjectId(notificationId),
      recipientId: new Types.ObjectId(recipientId),
      actorId: new Types.ObjectId(actorId),
      type: NotificationType.FOLLOW,
      message: 'hi',
      isRead: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      save,
    };
    notificationModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(doc),
    });
    notificationModel.countDocuments.mockReturnValue({
      exec: jest.fn().mockResolvedValue(0),
    });

    const result = await service.markOneRead(recipientId, notificationId);
    expect(save).toHaveBeenCalled();
    expect(result.unreadCount).toBe(0);
    expect(doc.isRead).toBe(true);
  });

  it('marks all as read', async () => {
    notificationModel.updateMany.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ modifiedCount: 2 }),
    });
    const result = await service.markAllRead(recipientId);
    expect(result.unreadCount).toBe(0);
    expect(notificationModel.updateMany).toHaveBeenCalled();
  });

  it('clears all for the user', async () => {
    notificationModel.deleteMany.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ deletedCount: 3 }),
    });
    const result = await service.clearAll(recipientId);
    expect(result.deletedCount).toBe(3);
    expect(notificationModel.deleteMany).toHaveBeenCalledWith({
      recipientId: new Types.ObjectId(recipientId),
    });
  });

  it('throws when notification missing', async () => {
    notificationModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(
      service.markOneRead(recipientId, notificationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
