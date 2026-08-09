import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { PostsService } from './posts.service';
import { Comment } from './schemas/comment.schema';
import { Post, PostMediaType, PostStatus } from './schemas/post.schema';
import { Report } from './schemas/report.schema';

describe('PostsService', () => {
  let service: PostsService;
  const userId = new Types.ObjectId().toString();
  const otherId = new Types.ObjectId().toString();
  const postId = new Types.ObjectId().toString();

  let postModel: {
    create: jest.Mock;
    findById: jest.Mock;
    find: jest.Mock;
  };
  let commentModel: { create: jest.Mock; find: jest.Mock };
  let reportModel: { create: jest.Mock };
  let mediaService: { saveUploads: jest.Mock };
  let notificationsService: { createNotification: jest.Mock };
  let notificationsGateway: { emitToUsers: jest.Mock };
  let friendsService: {
    getContentAudienceIds: jest.Mock;
    getFeedAuthorIds: jest.Mock;
  };
  let usersService: { findById: jest.Mock; findByIds: jest.Mock; toPublicUser: jest.Mock };

  beforeEach(async () => {
    postModel = {
      create: jest.fn(),
      findById: jest.fn(),
      find: jest.fn(),
    };
    commentModel = {
      create: jest.fn(),
      find: jest.fn(),
    };
    reportModel = { create: jest.fn() };
    mediaService = { saveUploads: jest.fn().mockResolvedValue([]) };
    notificationsService = { createNotification: jest.fn() };
    notificationsGateway = { emitToUsers: jest.fn() };
    friendsService = {
      getContentAudienceIds: jest.fn().mockResolvedValue([otherId]),
      getFeedAuthorIds: jest.fn().mockResolvedValue([userId, otherId]),
    };
    usersService = {
      findById: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(userId),
        fullName: 'Author',
        email: 'a@example.com',
      }),
      findByIds: jest.fn().mockResolvedValue([]),
      toPublicUser: jest.fn().mockImplementation((u) => ({
        id: u._id.toString(),
        fullName: u.fullName,
      })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PostsService,
        { provide: getModelToken(Post.name), useValue: postModel },
        { provide: getModelToken(Comment.name), useValue: commentModel },
        { provide: getModelToken(Report.name), useValue: reportModel },
        { provide: UsersService, useValue: usersService },
        { provide: FriendsService, useValue: friendsService },
        { provide: MediaService, useValue: mediaService },
        {
          provide: ModerationService,
          useValue: {
            moderateContent: jest.fn().mockResolvedValue({ verdict: 'SAFE' }),
          },
        },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: NotificationsGateway, useValue: notificationsGateway },
      ],
    }).compile();

    service = module.get(PostsService);
  });

  it('rejects empty posts', async () => {
    await expect(service.createPost(userId, '   ', [])).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('creates a text post and emits feed:new_post', async () => {
    const created = {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(userId),
      content: 'Hello',
      mediaUrls: [],
      mediaType: PostMediaType.NONE,
      likes: [],
      dislikes: [],
      commentCount: 0,
      isDeleted: false,
      status: PostStatus.PUBLISHED,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    postModel.create.mockResolvedValue(created);

    const result = await service.createPost(userId, 'Hello', []);
    expect(result.post.content).toBe('Hello');
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledWith(
      [otherId],
      'feed:new_post',
      expect.objectContaining({ itemType: 'post' }),
    );
  });

  it('enforces exclusive like/dislike and skips self-notify', async () => {
    const doc = {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(userId),
      content: 'Hi',
      mediaUrls: [],
      mediaType: PostMediaType.NONE,
      likes: [] as Types.ObjectId[],
      dislikes: [new Types.ObjectId(otherId)],
      commentCount: 0,
      isDeleted: false,
      status: PostStatus.PUBLISHED,
      createdAt: new Date(),
      updatedAt: new Date(),
      save: jest.fn().mockResolvedValue(undefined),
    };
    postModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) });

    await service.likePost(otherId, postId);
    expect(doc.likes.map(String)).toContain(otherId);
    expect(doc.dislikes.map(String)).not.toContain(otherId);
    expect(notificationsService.createNotification).toHaveBeenCalled();

    notificationsService.createNotification.mockClear();
    await service.likePost(userId, postId);
    expect(notificationsService.createNotification).not.toHaveBeenCalled();
  });

  it('soft-deletes only own posts', async () => {
    const doc = {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(otherId),
      isDeleted: false,
      status: PostStatus.PUBLISHED,
      save: jest.fn(),
    };
    postModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) });
    await expect(service.softDeletePost(userId, postId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('records a report for another user post', async () => {
    const doc = {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(otherId),
      isDeleted: false,
      status: PostStatus.PUBLISHED,
    };
    postModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) });
    reportModel.create.mockResolvedValue({});
    const result = await service.reportPost(userId, postId, 'Spam content here');
    expect(result.message).toMatch(/submitted/i);
    expect(reportModel.create).toHaveBeenCalled();
  });
});
