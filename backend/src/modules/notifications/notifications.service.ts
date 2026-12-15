import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  FriendRequest,
  FriendRequestDocument,
  FriendRequestStatus,
} from '../friends/schemas/friend-request.schema';
import {
  Story,
  StoryDocument,
  StoryStatus,
} from '../stories/schemas/story.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { NotificationsGateway } from './notifications.gateway';
import {
  Notification,
  NotificationDocument,
  NotificationType,
} from './schemas/notification.schema';

export type CreateNotificationInput = {
  recipientId: string;
  actorId?: string;
  type: NotificationType | `${NotificationType}`;
  referenceId?: string;
  contextId?: string;
  message: string;
};

@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Story.name)
    private readonly storyModel: Model<StoryDocument>,
    @InjectModel(FriendRequest.name)
    private readonly friendRequestModel: Model<FriendRequestDocument>,
    @Inject(forwardRef(() => NotificationsGateway))
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  /**
   * Reusable creator for current producers and future M4/M7 modules.
   * Persists the notification, then emits `notification:new` if recipient is online.
   */
  async createNotification(input: CreateNotificationInput) {
    if (!Types.ObjectId.isValid(input.recipientId)) {
      throw new NotFoundException('Recipient not found.');
    }

    const doc = await this.notificationModel.create({
      recipientId: new Types.ObjectId(input.recipientId),
      actorId:
        input.actorId && Types.ObjectId.isValid(input.actorId)
          ? new Types.ObjectId(input.actorId)
          : undefined,
      type: input.type as NotificationType,
      referenceId:
        input.referenceId && Types.ObjectId.isValid(input.referenceId)
          ? new Types.ObjectId(input.referenceId)
          : undefined,
      contextId:
        input.contextId && Types.ObjectId.isValid(input.contextId)
          ? new Types.ObjectId(input.contextId)
          : undefined,
      message: input.message,
      isRead: false,
      isHandled: false,
    });

    const dto = await this.toDto(doc);
    const payload = this.isStoryLike(dto)
      ? { ...dto, storyAvailable: true }
      : dto;
    this.notificationsGateway.emitNotificationNew(input.recipientId, payload);
    return payload;
  }

  /** Whether the recipient still has this exact notification from this person. */
  async alreadySent(input: {
    recipientId: string;
    actorId: string;
    type: NotificationType;
    referenceId: string;
  }): Promise<boolean> {
    const found = await this.notificationModel
      .exists({
        recipientId: new Types.ObjectId(input.recipientId),
        actorId: new Types.ObjectId(input.actorId),
        type: input.type,
        referenceId: new Types.ObjectId(input.referenceId),
      })
      .exec();
    return Boolean(found);
  }

  /**
   * Marks the original "sent you a friend request" notification so Accept/Decline
   * cannot be offered again after the request is accepted, declined, or cancelled.
   */
  async markIncomingFriendRequestHandled(referenceId: string) {
    if (!Types.ObjectId.isValid(referenceId)) return;

    const docs = await this.notificationModel
      .find({
        referenceId: new Types.ObjectId(referenceId),
        type: NotificationType.FRIEND_REQUEST,
        message: { $regex: /sent you a friend request/i },
        isHandled: { $ne: true },
      })
      .exec();
    if (!docs.length) return;

    await this.notificationModel
      .updateMany(
        { _id: { $in: docs.map((doc) => doc._id) } },
        { $set: { isHandled: true, isRead: true } },
      )
      .exec();

    for (const doc of docs) {
      this.notificationsGateway.emitToUsers(
        [doc.recipientId.toString()],
        'notification:handled',
        {
          id: doc._id.toString(),
          referenceId,
          isHandled: true,
          isRead: true,
        },
      );
    }
  }

  async listForUser(userId: string, limit = 50, skip = 0) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const safeSkip = Math.max(skip, 0);
    await this.settleStaleFriendRequestNotifications(userId);

    const [items, unreadCount, total] = await Promise.all([
      this.notificationModel
        .find({ recipientId: new Types.ObjectId(userId) })
        .sort({ createdAt: -1 })
        .skip(safeSkip)
        .limit(safeLimit)
        .exec(),
      this.notificationModel
        .countDocuments({
          recipientId: new Types.ObjectId(userId),
          isRead: false,
        })
        .exec(),
      this.notificationModel
        .countDocuments({ recipientId: new Types.ObjectId(userId) })
        .exec(),
    ]);

    const notifications = await Promise.all(items.map((n) => this.toDto(n)));
    const withStories = await this.attachStoryAvailability(notifications);
    return {
      notifications: withStories,
      unreadCount,
      total,
      limit: safeLimit,
      skip: safeSkip,
    };
  }

  async getUnreadCount(userId: string) {
    const unreadCount = await this.notificationModel
      .countDocuments({
        recipientId: new Types.ObjectId(userId),
        isRead: false,
      })
      .exec();
    return { unreadCount };
  }

  async markOneRead(userId: string, notificationId: string) {
    if (!Types.ObjectId.isValid(notificationId)) {
      throw new NotFoundException('Notification not found.');
    }

    const notification = await this.notificationModel
      .findById(notificationId)
      .exec();
    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    if (notification.recipientId.toString() !== userId) {
      throw new ForbiddenException(
        'You can only update your own notifications.',
      );
    }

    if (!notification.isRead) {
      notification.isRead = true;
      await notification.save();
    }

    return {
      message: 'Notification marked as read.',
      notification: await this.toDto(notification),
      ...(await this.getUnreadCount(userId)),
    };
  }

  async markAllRead(userId: string) {
    await this.notificationModel
      .updateMany(
        {
          recipientId: new Types.ObjectId(userId),
          isRead: false,
        },
        { $set: { isRead: true } },
      )
      .exec();

    return {
      message: 'All notifications marked as read.',
      unreadCount: 0,
    };
  }

  /**
   * Drops notifications that only exist because A and B are friends.
   * Follow and post notifications are left in place.
   */
  async removeFriendshipPairNotifications(userA: string, userB: string) {
    if (!Types.ObjectId.isValid(userA) || !Types.ObjectId.isValid(userB)) return;
    const a = new Types.ObjectId(userA);
    const b = new Types.ObjectId(userB);
    const friendTypes = [
      NotificationType.FRIEND_REQUEST,
      NotificationType.FRIEND_ACCEPT,
      NotificationType.MESSAGE,
    ];
    await this.notificationModel
      .deleteMany({
        $or: [
          { recipientId: a, actorId: b, type: { $in: friendTypes } },
          { recipientId: b, actorId: a, type: { $in: friendTypes } },
          {
            recipientId: a,
            actorId: b,
            type: NotificationType.LIKE,
            message: { $regex: /liked your story/i },
          },
          {
            recipientId: b,
            actorId: a,
            type: NotificationType.LIKE,
            message: { $regex: /liked your story/i },
          },
        ],
      })
      .exec();
  }

  async clearAll(userId: string) {
    const result = await this.notificationModel
      .deleteMany({ recipientId: new Types.ObjectId(userId) })
      .exec();

    return {
      message: 'All notifications cleared.',
      deletedCount: result.deletedCount ?? 0,
      unreadCount: 0,
    };
  }

  private async settleStaleFriendRequestNotifications(userId: string) {
    const open = await this.notificationModel
      .find({
        recipientId: new Types.ObjectId(userId),
        type: NotificationType.FRIEND_REQUEST,
        isHandled: { $ne: true },
        message: { $regex: /sent you a friend request/i },
        referenceId: { $exists: true, $ne: null },
      })
      .exec();
    if (!open.length) return;

    const referenceIds = open
      .map((notification) => notification.referenceId)
      .filter((id): id is Types.ObjectId => Boolean(id));
    const stillPending = await this.friendRequestModel
      .find({
        _id: { $in: referenceIds },
        receiverId: new Types.ObjectId(userId),
        status: FriendRequestStatus.PENDING,
        $or: [
          { expiresAt: { $exists: false } },
          { expiresAt: null },
          { expiresAt: { $gt: new Date() } },
        ],
      })
      .select('_id')
      .exec();
    const pendingIds = new Set(
      stillPending.map((request) => request._id.toString()),
    );
    const staleIds = open
      .filter(
        (notification) =>
          !notification.referenceId ||
          !pendingIds.has(notification.referenceId.toString()),
      )
      .map((notification) => notification._id);
    if (!staleIds.length) return;

    await this.notificationModel
      .updateMany(
        { _id: { $in: staleIds } },
        { $set: { isHandled: true, isRead: true } },
      )
      .exec();
  }

  private isStoryLike(notification: { type?: string; message?: string }) {
    return (
      notification.type === NotificationType.LIKE &&
      /liked your story/i.test(notification.message || '')
    );
  }

  private async attachStoryAvailability<T extends { type?: string; message?: string; referenceId?: string | null }>(
    notifications: T[],
  ) {
    const storyIds = notifications
      .filter((notification) => this.isStoryLike(notification) && notification.referenceId)
      .map((notification) => notification.referenceId as string)
      .filter((id) => Types.ObjectId.isValid(id));
    if (!storyIds.length) return notifications;

    const available = await this.storyModel
      .find({
        _id: { $in: storyIds.map((id) => new Types.ObjectId(id)) },
        status: StoryStatus.PUBLISHED,
        expiresAt: { $gt: new Date() },
      })
      .select('_id')
      .lean();
    const availableIds = new Set(available.map((story) => story._id.toString()));

    return notifications.map((notification) => {
      if (!this.isStoryLike(notification)) return notification;
      return {
        ...notification,
        storyAvailable: notification.referenceId
          ? availableIds.has(notification.referenceId)
          : false,
      };
    });
  }

  private async toDto(notification: NotificationDocument) {
    let actor = null;
    if (notification.actorId) {
      const user = await this.userModel
        .findById(notification.actorId)
        .exec();
      if (user) {
        actor = {
          id: user._id.toString(),
          fullName: user.fullName,
          email: user.email,
          profilePicture: user.profilePicture ?? null,
        };
      }
    }

    return {
      id: notification._id.toString(),
      recipientId: notification.recipientId.toString(),
      actorId: notification.actorId?.toString() ?? null,
      actor,
      type: notification.type,
      referenceId: notification.referenceId?.toString() ?? null,
      contextId: notification.contextId?.toString() ?? null,
      message: notification.message,
      isRead: notification.isRead,
      isHandled: Boolean(notification.isHandled),
      createdAt: notification.createdAt ?? null,
      updatedAt: notification.updatedAt ?? null,
    };
  }
}
