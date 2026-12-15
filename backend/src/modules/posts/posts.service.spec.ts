import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CategorizationService } from '../categorization/categorization.service';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { PostsService } from './posts.service';
import { Comment } from './schemas/comment.schema';
import { PostShare } from './schemas/post-share.schema';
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
  let commentModel: { create: jest.Mock; find: jest.Mock; findOne: jest.Mock };
  let reportModel: { create: jest.Mock };
  let mediaService: { saveUploads: jest.Mock };
  let moderationService: {
    evaluateForPublish: jest.Mock;
    attachContentId: jest.Mock;
    rescanReportedPost: jest.Mock;
  };
  let notificationsService: {
    createNotification: jest.Mock;
    alreadySent: jest.Mock;
  };
  let notificationsGateway: { emitToUsers: jest.Mock };
  let categorizationService: { kick: jest.Mock };
  let friendsService: {
    getContentAudienceIds: jest.Mock;
    assertCanViewProfile: jest.Mock;
    filterViewers: jest.Mock;
  };
  let usersService: { findById: jest.Mock; findByIds: jest.Mock; toPublicUser: jest.Mock };

  beforeEach(async () => {
    postModel = {
      create: jest.fn(),
      findById: jest.fn(),
      find: jest.fn(),
      findOneAndUpdate: jest.fn().mockImplementation((_filter, update) => ({
        exec: async () => {
          const doc = await postModel.findById().exec();
          if (!doc) return null;
          const gone = update.$pull?.likes;
          if (gone) {
            if (!doc.likes.some((id) => id.equals(gone))) return null;
            doc.likes = doc.likes.filter((id) => !id.equals(gone));
            return doc;
          }
          const uid = update.$addToSet?.likes;
          if (!uid || doc.likes.some((id) => id.equals(uid))) return null;
          doc.dislikes = doc.dislikes.filter((id) => !id.equals(uid));
          doc.likes.push(uid);
          return doc;
        },
      })),
    };
    commentModel = {
      create: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn().mockReturnValue({
        sort: () => ({ exec: async () => null }),
        exec: async () => null,
      }),
    };
    reportModel = { create: jest.fn() };
    mediaService = { saveUploads: jest.fn().mockResolvedValue([]) };
    moderationService = {
      evaluateForPublish: jest.fn().mockResolvedValue({
        outcome: 'PUBLISH',
        verdict: 'SAFE',
        confidenceScore: 98,
        reason: 'ok',
        message: 'Content published successfully',
        queueId: new Types.ObjectId().toString(),
      }),
      attachContentId: jest.fn().mockResolvedValue(undefined),
      rescanReportedPost: jest.fn().mockResolvedValue({
        decision: {
          outcome: 'PUBLISH',
          verdict: 'SAFE',
          reason: 'ok',
          queueId: new Types.ObjectId().toString(),
        },
        hidden: false,
      }),
    };
    notificationsService = {
      createNotification: jest.fn(),
      alreadySent: jest.fn().mockResolvedValue(false),
    };
    notificationsGateway = { emitToUsers: jest.fn() };
    categorizationService = { kick: jest.fn() };
    friendsService = {
      getContentAudienceIds: jest.fn().mockResolvedValue([otherId]),
      assertCanViewProfile: jest.fn().mockResolvedValue(undefined),
      filterViewers: jest.fn(),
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
        {
          provide: getModelToken(PostShare.name),
          useValue: {
            countDocuments: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
            exists: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
            find: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
            deleteMany: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
          },
        },
        { provide: getModelToken(Comment.name), useValue: commentModel },
        { provide: getModelToken(Report.name), useValue: reportModel },
        { provide: UsersService, useValue: usersService },
        { provide: FriendsService, useValue: friendsService },
        { provide: MediaService, useValue: mediaService },
        { provide: ModerationService, useValue: moderationService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: NotificationsGateway, useValue: notificationsGateway },
        { provide: CategorizationService, useValue: categorizationService },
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
      expect.arrayContaining([otherId, userId]),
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
    await service.likePost(otherId, postId);
    expect(doc.likes.filter((id) => String(id) === otherId)).toHaveLength(1);
    expect(notificationsService.createNotification).not.toHaveBeenCalled();

    notificationsService.createNotification.mockClear();
    await expect(service.likePost(userId, postId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(doc.likes.map(String)).not.toContain(userId);
    expect(notificationsService.createNotification).not.toHaveBeenCalled();
  });

  describe('unliking', () => {
    const likedPost = (over = {}) => ({
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(userId),
      content: 'Hi',
      mediaUrls: [],
      mediaType: PostMediaType.NONE,
      likes: [new Types.ObjectId(otherId)] as Types.ObjectId[],
      dislikes: [] as Types.ObjectId[],
      commentCount: 0,
      isDeleted: false,
      status: PostStatus.PUBLISHED,
      ...over,
    });

    it('takes the like back and tells the audience once', async () => {
      const doc = likedPost();
      postModel.findById.mockReturnValue({ exec: async () => doc });

      const result = await service.unlikePost(otherId, postId);
      expect(result.post).toMatchObject({ likeCount: 0, viewerReaction: null });
      expect(notificationsGateway.emitToUsers).toHaveBeenCalledWith(
        expect.anything(),
        'reaction:update',
        expect.objectContaining({ postId, likeCount: 0, likes: [] }),
      );

      notificationsGateway.emitToUsers.mockClear();
      await service.unlikePost(otherId, postId);
      expect(notificationsGateway.emitToUsers).not.toHaveBeenCalled();
    });

    it('does not notify the owner again when the like comes back', async () => {
      const doc = likedPost({ likes: [] });
      postModel.findById.mockReturnValue({ exec: async () => doc });
      await service.likePost(otherId, postId);
      await service.unlikePost(otherId, postId);
      notificationsService.alreadySent.mockResolvedValue(true);
      await service.likePost(otherId, postId);

      expect(doc.likes.map(String)).toEqual([otherId]);
      expect(notificationsService.createNotification).toHaveBeenCalledTimes(1);
    });
  });

  it('includes the latest comment only when the post has comments', async () => {
    const doc = {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(otherId),
      likes: [],
      dislikes: [],
      commentCount: 0,
    };
    expect((await service.toPostDto(doc as never)).latestComment).toBeNull();
    expect(commentModel.findOne).not.toHaveBeenCalled();

    const comment = {
      _id: new Types.ObjectId(),
      authorId: new Types.ObjectId(userId),
      content: 'Nice one',
      createdAt: new Date(),
    };
    commentModel.findOne.mockReturnValue({
      sort: () => ({ exec: async () => comment }),
    });
    const dto = await service.toPostDto({ ...doc, commentCount: 1 } as never);
    expect(dto.latestComment).toMatchObject({ content: 'Nice one', authorId: userId });
    expect(commentModel.findOne).toHaveBeenCalledWith({
      postId: doc._id,
      isDeleted: false,
    });
  });

  it('refuses every action on a post of a profile the viewer cannot see', async () => {
    postModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(postId),
        authorId: new Types.ObjectId(otherId),
        isDeleted: false,
        status: PostStatus.PUBLISHED,
        likes: [],
        dislikes: [],
      }),
    });
    friendsService.assertCanViewProfile.mockRejectedValue(new ForbiddenException());
    for (const attempt of [
      () => service.getPost(userId, postId),
      () => service.likePost(userId, postId),
      () => service.unlikePost(userId, postId),
      () => service.dislikePost(userId, postId),
      () => service.listComments(userId, postId),
      () => service.addComment(userId, postId, 'hi'),
      () => service.sharePost(userId, postId),
      () => service.listLikers(userId, postId),
      () => service.listSharers(userId, postId),
      () => service.listAuthorPosts(userId, otherId),
    ]) {
      await expect(attempt()).rejects.toBeInstanceOf(ForbiddenException);
    }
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

  it('rejects unsafe posts, keeping only a hidden REJECTED record', async () => {
    postModel.create.mockResolvedValueOnce({ _id: new Types.ObjectId() });
    moderationService.evaluateForPublish.mockResolvedValue({
      outcome: 'REJECT',
      verdict: 'UNSAFE',
      confidenceScore: 95,
      reason: 'unsafe',
      message: 'Your content was flagged and could not be posted.',
      queueId: new Types.ObjectId().toString(),
    });

    await expect(service.createPost(userId, 'bad', [])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(postModel.create).toHaveBeenCalledTimes(1);
    expect(postModel.create.mock.calls[0][0]).toMatchObject({ status: 'REJECTED' });
    expect(moderationService.evaluateForPublish.mock.calls[0][0]).toMatchObject({ authorId: userId });
    expect(notificationsGateway.emitToUsers).not.toHaveBeenCalled();
  });

  it('holds pending posts as PENDING_MODERATION without feed emit (D2)', async () => {
    const queueId = new Types.ObjectId().toString();
    moderationService.evaluateForPublish.mockResolvedValue({
      outcome: 'HOLD_PENDING',
      verdict: null,
      confidenceScore: null,
      reason: 'timeout',
      message: 'Your content is under review and will be published shortly.',
      queueId,
    });
    const pending = {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(userId),
      content: 'Hello',
      mediaUrls: [],
      mediaType: PostMediaType.NONE,
      likes: [],
      dislikes: [],
      commentCount: 0,
      isDeleted: false,
      status: PostStatus.PENDING_MODERATION,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    postModel.create.mockResolvedValue(pending);

    const result = await service.createPost(userId, 'Hello', []);
    expect(result.post.status).toBe(PostStatus.PENDING_MODERATION);
    expect(result.moderation.outcome).toBe('HOLD_PENDING');
    expect(notificationsGateway.emitToUsers).not.toHaveBeenCalled();
    expect(moderationService.attachContentId).toHaveBeenCalledWith(
      queueId,
      postId,
    );
  });

  it('rejects an unreadable post video before upload', async () => {
    moderationService.evaluateForPublish.mockResolvedValue({
      outcome: 'REJECT',
      verdict: 'UNSAFE',
      reason: 'video blocked',
      message: 'Video moderation is not available yet.',
      queueId: new Types.ObjectId().toString(),
      videoBlocked: true,
    });

    await expect(
      service.createPost(userId, 'clip', [
        { mimetype: 'video/mp4', originalname: 'a.mp4' } as Express.Multer.File,
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mediaService.saveUploads).not.toHaveBeenCalled();
  });
});
