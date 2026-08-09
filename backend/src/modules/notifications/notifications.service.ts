import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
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
  message: string;
};

@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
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
      message: input.message,
      isRead: false,
    });

    const dto = await this.toDto(doc);
    this.notificationsGateway.emitNotificationNew(input.recipientId, dto);
    return dto;
  }

  async listForUser(userId: string, limit = 50, skip = 0) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const safeSkip = Math.max(skip, 0);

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
    return { notifications, unreadCount, total, limit: safeLimit, skip: safeSkip };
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
      message: notification.message,
      isRead: notification.isRead,
      createdAt: notification.createdAt ?? null,
      updatedAt: notification.updatedAt ?? null,
    };
  }
}
