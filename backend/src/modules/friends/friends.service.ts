import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { FRIEND_REQUEST_PENDING_EXPIRY_MS } from '../../common/constants/social.constants';
import { isPublicProfile } from '../../common/constants/interest.constants';
import { UserDocument } from '../users/schemas/user.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { UsersService } from '../users/users.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { Story, StoryDocument } from '../stories/schemas/story.schema';
import { Follow, FollowDocument } from './schemas/follow.schema';
import {
  FriendRequest,
  FriendRequestDocument,
  FriendRequestStatus,
} from './schemas/friend-request.schema';

@Injectable()
export class FriendsService {
  constructor(
    @InjectModel(FriendRequest.name)
    private readonly friendRequestModel: Model<FriendRequestDocument>,
    @InjectModel(Follow.name)
    private readonly followModel: Model<FollowDocument>,
    private readonly usersService: UsersService,
    @Inject(forwardRef(() => NotificationsService))
    private readonly notificationsService: NotificationsService,
    @InjectModel(Story.name)
    private readonly storyModel: Model<StoryDocument>,
    @Optional()
    @Inject(forwardRef(() => NotificationsGateway))
    private readonly notificationsGateway?: NotificationsGateway,
  ) {}

  async sendRequest(senderId: string, receiverId: string) {
    if (senderId === receiverId) {
      throw new BadRequestException('You cannot send a friend request to yourself.');
    }

    const receiver = await this.requireActiveUser(receiverId);
    const sender = await this.requireActiveUser(senderId);

    if (await this.areFriends(senderId, receiverId)) {
      throw new ConflictException('You are already friends.');
    }

    await this.expireOverduePendingBetween(senderId, receiverId);

    const pending = await this.findPendingBetween(senderId, receiverId);
    if (pending) {
      throw new ConflictException('Friend request already sent.');
    }

    const expiresAt = new Date(Date.now() + FRIEND_REQUEST_PENDING_EXPIRY_MS);
    const created = await this.friendRequestModel.create({
      senderId: new Types.ObjectId(senderId),
      receiverId: new Types.ObjectId(receiverId),
      status: FriendRequestStatus.PENDING,
      expiresAt,
    });

    await this.notificationsService.createNotification({
      recipientId: receiverId,
      actorId: senderId,
      type: NotificationType.FRIEND_REQUEST,
      referenceId: created._id.toString(),
      message: `${sender.fullName} sent you a friend request.`,
    });
    await this.emitSocialCounts([senderId, receiverId]);

    return {
      message: 'Friend request sent.',
      request: this.toRequestDto(created),
      receiver: this.usersService.toPublicUser(receiver),
    };
  }

  async acceptRequest(userId: string, requestId: string) {
    const request = await this.getRequestOrThrow(requestId);
    await this.assertActionableRequest(request);

    if (request.receiverId.toString() !== userId) {
      throw new ForbiddenException('Only the recipient can accept this request.');
    }

    if (await this.areFriends(request.senderId.toString(), request.receiverId.toString())) {
      throw new ConflictException('You are already friends.');
    }

    request.status = FriendRequestStatus.ACCEPTED;
    request.respondedAt = new Date();
    request.expiresAt = undefined;
    await request.save();
    await this.notificationsService.markIncomingFriendRequestHandled(
      request._id.toString(),
    );

    const acceptor = await this.requireActiveUser(userId);
    await this.notificationsService.createNotification({
      recipientId: request.senderId.toString(),
      actorId: userId,
      type: NotificationType.FRIEND_ACCEPT,
      referenceId: request._id.toString(),
      message: `${acceptor.fullName} accepted your friend request.`,
    });
    await this.emitSocialCounts([
      request.senderId.toString(),
      request.receiverId.toString(),
    ]);

    return {
      message: 'Friend request accepted.',
      request: this.toRequestDto(request),
    };
  }

  async rejectRequest(userId: string, requestId: string) {
    const request = await this.getRequestOrThrow(requestId);
    await this.assertActionableRequest(request);

    if (request.receiverId.toString() !== userId) {
      throw new ForbiddenException('Only the recipient can decline this request.');
    }

    const decliner = await this.requireActiveUser(userId);
    await this.notificationsService.markIncomingFriendRequestHandled(
      request._id.toString(),
    );
    // Notify sender before deleting the FriendRequest (M2 UC-6.1 + M3 D5/D13)
    await this.notificationsService.createNotification({
      recipientId: request.senderId.toString(),
      actorId: userId,
      type: NotificationType.FRIEND_REQUEST,
      referenceId: request._id.toString(),
      message: `${decliner.fullName} declined your friend request.`,
    });

    await this.friendRequestModel.deleteOne({ _id: request._id });
    await this.emitSocialCounts([
      request.senderId.toString(),
      request.receiverId.toString(),
    ]);

    return { message: 'Friend request declined.' };
  }

  async cancelRequest(userId: string, requestId: string) {
    const request = await this.getRequestOrThrow(requestId);
    await this.assertActionableRequest(request);

    if (request.senderId.toString() !== userId) {
      throw new ForbiddenException('Only the sender can cancel this request.');
    }

    await this.notificationsService.markIncomingFriendRequestHandled(
      request._id.toString(),
    );
    await this.friendRequestModel.deleteOne({ _id: request._id });
    await this.emitSocialCounts([
      request.senderId.toString(),
      request.receiverId.toString(),
    ]);
    return { message: 'Friend request cancelled.' };
  }

  async listRequests(userId: string, direction: 'incoming' | 'outgoing' | 'all' = 'all') {
    await this.expireOverduePendingForUser(userId);

    const userObjectId = new Types.ObjectId(userId);
    const filter: Record<string, unknown> = {
      status: FriendRequestStatus.PENDING,
    };

    if (direction === 'incoming') {
      filter.receiverId = userObjectId;
    } else if (direction === 'outgoing') {
      filter.senderId = userObjectId;
    } else {
      filter.$or = [{ senderId: userObjectId }, { receiverId: userObjectId }];
    }

    const requests = await this.friendRequestModel
      .find(filter)
      .sort({ createdAt: -1 })
      .exec();

    const userIds = new Set<string>();
    for (const req of requests) {
      userIds.add(req.senderId.toString());
      userIds.add(req.receiverId.toString());
    }

    const users = await this.usersService.findByIds([...userIds]);
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const viewable = await this.getViewable(userId, users);

    return {
      requests: requests.map((req) => ({
        ...this.toRequestDto(req),
        sender: userMap.has(req.senderId.toString())
          ? this.usersService.toPublicUser(
              userMap.get(req.senderId.toString())!,
              viewable.has(req.senderId.toString()),
            )
          : null,
        receiver: userMap.has(req.receiverId.toString())
          ? this.usersService.toPublicUser(
              userMap.get(req.receiverId.toString())!,
              viewable.has(req.receiverId.toString()),
            )
          : null,
      })),
    };
  }

  async unfriend(userId: string, otherUserId: string) {
    if (userId === otherUserId) {
      throw new BadRequestException('You cannot unfriend yourself.');
    }
    if (!Types.ObjectId.isValid(otherUserId)) {
      throw new BadRequestException('Invalid user id.');
    }

    const friendship = await this.friendRequestModel
      .findOne({
        status: FriendRequestStatus.ACCEPTED,
        $or: [
          {
            senderId: new Types.ObjectId(userId),
            receiverId: new Types.ObjectId(otherUserId),
          },
          {
            senderId: new Types.ObjectId(otherUserId),
            receiverId: new Types.ObjectId(userId),
          },
        ],
      })
      .exec();
    if (!friendship) {
      throw new NotFoundException('You are not friends.');
    }

    await this.friendRequestModel.deleteOne({ _id: friendship._id });
    await this.notificationsService.removeFriendshipPairNotifications(
      userId,
      otherUserId,
    );
    await this.revokeStoryPairAccess(userId, otherUserId);

    this.notificationsGateway?.emitToUsers([userId, otherUserId], 'friend:removed', {
      userId,
      otherUserId,
    });
    this.notificationsGateway?.emitToUsers([userId], 'presence:update', {
      userId: otherUserId,
      status: 'offline',
    });
    this.notificationsGateway?.emitToUsers([otherUserId], 'presence:update', {
      userId,
      status: 'offline',
    });
    await this.emitSocialCounts([userId, otherUserId]);

    return { message: 'Friend removed.', userId, otherUserId };
  }

  /** Removes only this pair from each other's story viewers and likes. */
  private async revokeStoryPairAccess(userId: string, otherUserId: string) {
    const userObjectId = new Types.ObjectId(userId);
    const otherObjectId = new Types.ObjectId(otherUserId);
    await this.storyModel
      .updateMany(
        { authorId: userObjectId },
        { $pull: { viewers: { userId: otherObjectId }, likes: otherObjectId } },
      )
      .exec();
    await this.storyModel
      .updateMany(
        { authorId: otherObjectId },
        { $pull: { viewers: { userId: userObjectId }, likes: userObjectId } },
      )
      .exec();
  }

  async listFriends(userId: string, viewerId = userId) {
    await this.requireActiveUser(userId);
    const friendIds = await this.getFriendIds(userId);
    const friends = await this.usersService.findByIds(friendIds);
    return {
      friends: await this.presentUsers(viewerId, friends),
    };
  }

  /** Users this account follows. */
  async getFollowingIds(userId: string): Promise<string[]> {
    const edges = await this.followModel
      .find({ followerId: new Types.ObjectId(userId) })
      .exec();
    return edges.map((e) => e.followingId.toString());
  }

  /** Users who follow this account. */
  async getFollowerIds(userId: string): Promise<string[]> {
    const edges = await this.followModel
      .find({ followingId: new Types.ObjectId(userId) })
      .exec();
    return edges.map((e) => e.followerId.toString());
  }

  async getFriendIds(userId: string): Promise<string[]> {
    const friendships = await this.friendRequestModel
      .find({
        status: FriendRequestStatus.ACCEPTED,
        $or: [
          { senderId: new Types.ObjectId(userId) },
          { receiverId: new Types.ObjectId(userId) },
        ],
      })
      .exec();

    return friendships.map((f) =>
      f.senderId.toString() === userId
        ? f.receiverId.toString()
        : f.senderId.toString(),
    );
  }

  /**
   * The single access rule for profiles and everything they publish: public profiles are open
   * to every signed-in user, private ones to their owner, friends and followers only.
   * Inactive, suspended and deleted accounts are never viewable.
   */
  async getViewableProfileIds(
    viewerId: string,
    ownerIds: string[],
  ): Promise<Set<string>> {
    const owners = await this.usersService.findByIds([...new Set(ownerIds)]);
    return this.getViewable(viewerId, owners);
  }

  private async getViewable(
    viewerId: string,
    owners: UserDocument[],
  ): Promise<Set<string>> {
    const viewable = new Set<string>();
    const restricted: Types.ObjectId[] = [];
    for (const owner of owners) {
      const id = owner._id.toString();
      if (id === viewerId || isPublicProfile(owner)) viewable.add(id);
      else restricted.push(new Types.ObjectId(id));
    }
    if (restricted.length === 0) return viewable;

    const viewer = new Types.ObjectId(viewerId);
    const [follows, friendships] = await Promise.all([
      this.followModel
        .find({ followerId: viewer, followingId: { $in: restricted } })
        .exec(),
      this.friendRequestModel
        .find({
          status: FriendRequestStatus.ACCEPTED,
          $or: [
            { senderId: viewer, receiverId: { $in: restricted } },
            { receiverId: viewer, senderId: { $in: restricted } },
          ],
        })
        .exec(),
    ]);
    follows.forEach((edge) => viewable.add(edge.followingId.toString()));
    friendships.forEach((edge) => {
      const sender = edge.senderId.toString();
      viewable.add(sender === viewerId ? edge.receiverId.toString() : sender);
    });
    return viewable;
  }

  async canViewProfile(viewerId: string, ownerId: string): Promise<boolean> {
    return (await this.getViewableProfileIds(viewerId, [ownerId])).has(ownerId);
  }

  async assertCanViewProfile(
    viewerId: string,
    ownerId: string,
    message = 'This profile is private.',
  ) {
    if (!Types.ObjectId.isValid(ownerId)) {
      throw new BadRequestException('Invalid user id.');
    }
    if (!(await this.canViewProfile(viewerId, ownerId))) {
      throw new ForbiddenException(message);
    }
  }

  /** Users as this viewer may see them; private profiles keep their details hidden. */
  async presentUsers(viewerId: string, users: UserDocument[]) {
    const viewable = await this.getViewable(viewerId, users);
    return users.map((user) =>
      this.usersService.toPublicUser(user, viewable.has(user._id.toString())),
    );
  }

  /** Keeps only the users allowed to see this owner's content. */
  async filterViewers(ownerId: string, userIds: string[]): Promise<string[]> {
    const owner = await this.usersService.findById(ownerId);
    if (!owner?.isActive) return [];
    if (isPublicProfile(owner)) return userIds;
    const allowed = new Set(await this.getContentAudienceIds(ownerId));
    allowed.add(ownerId);
    return userIds.filter((id) => allowed.has(id));
  }

  /**
   * Feed audience authors for a viewer (D4=C):
   * self ∪ following ∪ friends.
   */
  async getFeedAuthorIds(viewerId: string): Promise<string[]> {
    const [following, friends] = await Promise.all([
      this.getFollowingIds(viewerId),
      this.getFriendIds(viewerId),
    ]);
    return [...new Set([viewerId, ...following, ...friends])];
  }

  /**
   * Users who should receive realtime fanout for an author's new content:
   * followers ∪ friends (not the author).
   */
  async getContentAudienceIds(authorId: string): Promise<string[]> {
    const [followers, friends] = await Promise.all([
      this.getFollowerIds(authorId),
      this.getFriendIds(authorId),
    ]);
    return [...new Set([...followers, ...friends])].filter((id) => id !== authorId);
  }

  async follow(followerId: string, followingId: string) {
    if (followerId === followingId) {
      throw new BadRequestException('You cannot follow yourself.');
    }

    // Following needs no approval, so a private profile is reached through a friend request instead.
    const target = await this.requireActiveUser(followingId);
    if (
      !isPublicProfile(target) &&
      !(await this.areFriends(followerId, followingId))
    ) {
      throw new ForbiddenException(
        'This profile is private. Send a friend request instead.',
      );
    }

    let createdFollowId: string | undefined;
    try {
      const created = await this.followModel.create({
        followerId: new Types.ObjectId(followerId),
        followingId: new Types.ObjectId(followingId),
      });
      createdFollowId = created._id?.toString();
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error &&
        'code' in error &&
        (error as { code?: number }).code === 11000
      ) {
        throw new ConflictException('You are already following this user.');
      }
      throw error;
    }

    const follower = await this.requireActiveUser(followerId);
    await this.notificationsService.createNotification({
      recipientId: followingId,
      actorId: followerId,
      type: NotificationType.FOLLOW,
      referenceId: createdFollowId ?? followerId,
      message: `${follower.fullName} started following you.`,
    });

    await this.emitSocialCounts([followerId, followingId]);
    return { message: 'Now following user.' };
  }

  async unfollow(followerId: string, followingId: string) {
    const result = await this.followModel
      .deleteOne({
        followerId: new Types.ObjectId(followerId),
        followingId: new Types.ObjectId(followingId),
      })
      .exec();

    if (result.deletedCount === 0) {
      throw new NotFoundException('Follow relationship not found.');
    }

    await this.emitSocialCounts([followerId, followingId]);
    return { message: 'Unfollowed user.' };
  }

  async getSocialCounts(userId: string) {
    const uid = new Types.ObjectId(userId);
    const [friendCount, followerCount, followingCount] = await Promise.all([
      this.friendRequestModel
        .countDocuments({
          status: FriendRequestStatus.ACCEPTED,
          $or: [{ senderId: uid }, { receiverId: uid }],
        })
        .exec(),
      this.followModel.countDocuments({ followingId: uid }).exec(),
      this.followModel.countDocuments({ followerId: uid }).exec(),
    ]);
    return { userId, friendCount, followerCount, followingCount };
  }

  private async emitSocialCounts(userIds: string[]) {
    if (!this.notificationsGateway) return;
    const unique = [...new Set(userIds.filter(Boolean))];
    const payloads = await Promise.all(
      unique.map((id) => this.getSocialCounts(id)),
    );
    for (const payload of payloads) {
      this.notificationsGateway.emitToUsers(unique, 'social:updated', payload);
    }
  }

  async listFollowers(userId: string, viewerId = userId) {
    await this.requireActiveUser(userId);
    const edges = await this.followModel
      .find({ followingId: new Types.ObjectId(userId) })
      .exec();
    const users = await this.usersService.findByIds(
      edges.map((e) => e.followerId.toString()),
    );
    return { followers: await this.presentUsers(viewerId, users) };
  }

  async listFollowing(userId: string, viewerId = userId) {
    await this.requireActiveUser(userId);
    const edges = await this.followModel
      .find({ followerId: new Types.ObjectId(userId) })
      .exec();
    const users = await this.usersService.findByIds(
      edges.map((e) => e.followingId.toString()),
    );
    return { following: await this.presentUsers(viewerId, users) };
  }

  async areFriends(userA: string, userB: string): Promise<boolean> {
    const count = await this.friendRequestModel
      .countDocuments({
        status: FriendRequestStatus.ACCEPTED,
        $or: [
          {
            senderId: new Types.ObjectId(userA),
            receiverId: new Types.ObjectId(userB),
          },
          {
            senderId: new Types.ObjectId(userB),
            receiverId: new Types.ObjectId(userA),
          },
        ],
      })
      .exec();
    return count > 0;
  }

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const count = await this.followModel
      .countDocuments({
        followerId: new Types.ObjectId(followerId),
        followingId: new Types.ObjectId(followingId),
      })
      .exec();
    return count > 0;
  }

  async getRelationshipState(viewerId: string, targetId: string) {
    if (viewerId === targetId) {
      return {
        isSelf: true,
        isFriend: false,
        isFollowing: false,
        pendingOutgoing: null,
        pendingIncoming: null,
      };
    }

    await this.expireOverduePendingBetween(viewerId, targetId);

    const [isFriend, isFollowing, pendingOutgoing, pendingIncoming] =
      await Promise.all([
        this.areFriends(viewerId, targetId),
        this.isFollowing(viewerId, targetId),
        this.friendRequestModel
          .findOne({
            senderId: new Types.ObjectId(viewerId),
            receiverId: new Types.ObjectId(targetId),
            status: FriendRequestStatus.PENDING,
          })
          .exec(),
        this.friendRequestModel
          .findOne({
            senderId: new Types.ObjectId(targetId),
            receiverId: new Types.ObjectId(viewerId),
            status: FriendRequestStatus.PENDING,
          })
          .exec(),
      ]);

    return {
      isSelf: false,
      isFriend,
      isFollowing,
      pendingOutgoing: pendingOutgoing ? this.toRequestDto(pendingOutgoing) : null,
      pendingIncoming: pendingIncoming ? this.toRequestDto(pendingIncoming) : null,
    };
  }

  private async requireActiveUser(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user id.');
    }
    const user = await this.usersService.findById(userId);
    if (!user || !user.isActive) {
      throw new NotFoundException('This user is unavailable.');
    }
    return user;
  }

  private async getRequestOrThrow(requestId: string) {
    if (!Types.ObjectId.isValid(requestId)) {
      throw new BadRequestException('Invalid friend request id.');
    }
    const request = await this.friendRequestModel.findById(requestId).exec();
    if (!request) {
      throw new NotFoundException('Friend request not found.');
    }
    return request;
  }

  private async findPendingBetween(userA: string, userB: string) {
    return this.friendRequestModel
      .findOne({
        status: FriendRequestStatus.PENDING,
        $or: [
          {
            senderId: new Types.ObjectId(userA),
            receiverId: new Types.ObjectId(userB),
          },
          {
            senderId: new Types.ObjectId(userB),
            receiverId: new Types.ObjectId(userA),
          },
        ],
      })
      .exec();
  }

  private async assertActionableRequest(request: FriendRequestDocument) {
    try {
      await this.ensurePendingNotExpired(request);
    } catch (error) {
      await this.notificationsService.markIncomingFriendRequestHandled(
        request._id.toString(),
      );
      throw error;
    }
  }

  private async ensurePendingNotExpired(request: FriendRequestDocument) {
    if (request.status !== FriendRequestStatus.PENDING) {
      throw new BadRequestException('Friend request is not pending.');
    }

    if (request.expiresAt && request.expiresAt.getTime() <= Date.now()) {
      request.status = FriendRequestStatus.EXPIRED;
      await request.save();
      throw new BadRequestException('Friend request has expired.');
    }
  }

  private async expireOverduePendingBetween(userA: string, userB: string) {
    await this.friendRequestModel
      .updateMany(
        {
          status: FriendRequestStatus.PENDING,
          expiresAt: { $lte: new Date() },
          $or: [
            {
              senderId: new Types.ObjectId(userA),
              receiverId: new Types.ObjectId(userB),
            },
            {
              senderId: new Types.ObjectId(userB),
              receiverId: new Types.ObjectId(userA),
            },
          ],
        },
        { $set: { status: FriendRequestStatus.EXPIRED } },
      )
      .exec();
  }

  private async expireOverduePendingForUser(userId: string) {
    const userObjectId = new Types.ObjectId(userId);
    await this.friendRequestModel
      .updateMany(
        {
          status: FriendRequestStatus.PENDING,
          expiresAt: { $lte: new Date() },
          $or: [{ senderId: userObjectId }, { receiverId: userObjectId }],
        },
        { $set: { status: FriendRequestStatus.EXPIRED } },
      )
      .exec();
  }

  private toRequestDto(request: FriendRequestDocument) {
    return {
      id: request._id.toString(),
      senderId: request.senderId.toString(),
      receiverId: request.receiverId.toString(),
      status: request.status,
      createdAt: request.createdAt,
      respondedAt: request.respondedAt ?? null,
      expiresAt: request.expiresAt ?? null,
    };
  }
}
