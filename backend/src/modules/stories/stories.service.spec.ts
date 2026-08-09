import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import { StoriesService } from './stories.service';
import { Story, StoryMediaType, StoryStatus } from './schemas/story.schema';

describe('StoriesService', () => {
  let service: StoriesService;
  const userId = new Types.ObjectId().toString();
  const otherId = new Types.ObjectId().toString();
  const storyId = new Types.ObjectId().toString();

  let storyModel: {
    create: jest.Mock;
    find: jest.Mock;
    findById: jest.Mock;
  };
  let mediaService: { saveUploads: jest.Mock };
  let moderationService: {
    evaluateForPublish: jest.Mock;
    attachContentId: jest.Mock;
  };
  let friendsService: {
    getFeedAuthorIds: jest.Mock;
    getContentAudienceIds: jest.Mock;
  };
  let notificationsGateway: { emitToUsers: jest.Mock };
  let usersService: { findById: jest.Mock; findByIds: jest.Mock; toPublicUser: jest.Mock };

  const pngFile = {
    mimetype: 'image/png',
    size: 1024,
    originalname: 'a.png',
    buffer: Buffer.from('png'),
  } as Express.Multer.File;

  beforeEach(async () => {
    storyModel = {
      create: jest.fn(),
      find: jest.fn(),
      findById: jest.fn(),
    };
    mediaService = {
      saveUploads: jest.fn().mockResolvedValue([
        { url: 'http://localhost/uploads/a.png', mimeType: 'image/png', size: 1024, kind: 'image' },
      ]),
    };
    moderationService = {
      evaluateForPublish: jest.fn().mockResolvedValue({
        outcome: 'PUBLISH',
        verdict: 'SAFE',
        confidenceScore: 98,
        reason: 'ok',
        message: 'ok',
        queueId: new Types.ObjectId().toString(),
      }),
      attachContentId: jest.fn(),
    };
    friendsService = {
      getFeedAuthorIds: jest.fn().mockResolvedValue([userId, otherId]),
      getContentAudienceIds: jest.fn().mockResolvedValue([otherId]),
    };
    notificationsGateway = { emitToUsers: jest.fn() };
    usersService = {
      findById: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(userId),
        fullName: 'Author',
      }),
      findByIds: jest.fn().mockResolvedValue([]),
      toPublicUser: jest.fn().mockImplementation((u) => ({
        id: u._id.toString(),
        fullName: u.fullName,
      })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StoriesService,
        { provide: getModelToken(Story.name), useValue: storyModel },
        { provide: UsersService, useValue: usersService },
        { provide: FriendsService, useValue: friendsService },
        { provide: MediaService, useValue: mediaService },
        { provide: ModerationService, useValue: moderationService },
        { provide: NotificationsGateway, useValue: notificationsGateway },
      ],
    }).compile();

    service = module.get(StoriesService);
  });

  it('rejects empty story upload', async () => {
    await expect(service.createStory(userId, undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects video stories (D5=C)', async () => {
    await expect(
      service.createStory(userId, {
        mimetype: 'video/mp4',
        size: 1000,
        originalname: 'v.mp4',
      } as Express.Multer.File),
    ).rejects.toThrow(/Video stories are not available/i);
    expect(mediaService.saveUploads).not.toHaveBeenCalled();
  });

  it('rejects GIF (D2=A)', async () => {
    await expect(
      service.createStory(userId, {
        mimetype: 'image/gif',
        size: 1000,
        originalname: 'a.gif',
      } as Express.Multer.File),
    ).rejects.toThrow(/JPG or PNG/i);
  });

  it('rejects images over 5MB', async () => {
    await expect(
      service.createStory(userId, {
        ...pngFile,
        size: 6 * 1024 * 1024,
      }),
    ).rejects.toThrow(/5MB/i);
  });

  it('creates SAFE published story and emits story:new', async () => {
    const created = {
      _id: new Types.ObjectId(storyId),
      authorId: new Types.ObjectId(userId),
      mediaUrl: 'http://localhost/uploads/a.png',
      mediaType: StoryMediaType.IMAGE,
      viewers: [],
      expiresAt: new Date(Date.now() + 86400000),
      status: StoryStatus.PUBLISHED,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    storyModel.create.mockResolvedValue(created);

    const result = await service.createStory(userId, pngFile);
    expect(result.story.status).toBe(StoryStatus.PUBLISHED);
    expect(result.story.expiresAt).toBeTruthy();
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledWith(
      [otherId],
      'story:new',
      expect.objectContaining({ authorId: userId }),
    );
  });

  it('holds pending stories without socket fanout (D6=C)', async () => {
    moderationService.evaluateForPublish.mockResolvedValue({
      outcome: 'HOLD_PENDING',
      verdict: null,
      reason: 'timeout',
      message: 'under review',
      queueId: new Types.ObjectId().toString(),
    });
    const pendingId = new Types.ObjectId().toString();
    storyModel.create.mockResolvedValue({
      _id: new Types.ObjectId(pendingId),
      authorId: new Types.ObjectId(userId),
      mediaUrl: 'http://localhost/uploads/a.png',
      mediaType: StoryMediaType.IMAGE,
      viewers: [],
      expiresAt: new Date(Date.now() + 86400000),
      status: StoryStatus.PENDING_MODERATION,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.createStory(userId, pngFile);
    expect(result.story.status).toBe(StoryStatus.PENDING_MODERATION);
    expect(notificationsGateway.emitToUsers).not.toHaveBeenCalled();
  });

  it('rejects UNSAFE without creating a story', async () => {
    moderationService.evaluateForPublish.mockResolvedValue({
      outcome: 'REJECT',
      verdict: 'UNSAFE',
      reason: 'bad',
      message: 'flagged',
      queueId: new Types.ObjectId().toString(),
    });
    await expect(service.createStory(userId, pngFile)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storyModel.create).not.toHaveBeenCalled();
  });

  it('groups multiple segments into one author ring (D1=C)', async () => {
    const now = new Date();
    const a1 = {
      _id: new Types.ObjectId(),
      authorId: new Types.ObjectId(userId),
      mediaUrl: 'u1',
      mediaType: StoryMediaType.IMAGE,
      viewers: [],
      expiresAt: new Date(now.getTime() + 100000),
      status: StoryStatus.PUBLISHED,
      createdAt: new Date(now.getTime() - 2000),
    };
    const a2 = {
      _id: new Types.ObjectId(),
      authorId: new Types.ObjectId(userId),
      mediaUrl: 'u2',
      mediaType: StoryMediaType.IMAGE,
      viewers: [],
      expiresAt: new Date(now.getTime() + 100000),
      status: StoryStatus.PUBLISHED,
      createdAt: now,
    };
    storyModel.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([a1, a2]),
      }),
    });

    const result = await service.listStoryRings(otherId);
    expect(result.rings).toHaveLength(1);
    expect(result.rings[0].storyCount).toBe(2);
    expect(result.rings[0].stories).toHaveLength(2);
  });

  it('excludes pending stories from public rings', async () => {
    storyModel.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      }),
    });
    await service.listStoryRings(userId);
    expect(storyModel.find).toHaveBeenCalledWith(
      expect.objectContaining({ status: StoryStatus.PUBLISHED }),
    );
  });

  it('forbids viewer list for non-owners', async () => {
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(storyId),
        authorId: new Types.ObjectId(userId),
        status: StoryStatus.PUBLISHED,
        expiresAt: new Date(Date.now() + 100000),
        viewers: [],
      }),
    });
    await expect(
      service.listViewers(otherId, storyId),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('records unique viewers only', async () => {
    const doc = {
      _id: new Types.ObjectId(storyId),
      authorId: new Types.ObjectId(userId),
      mediaUrl: 'u',
      mediaType: StoryMediaType.IMAGE,
      viewers: [] as { userId: Types.ObjectId; viewedAt: Date }[],
      expiresAt: new Date(Date.now() + 100000),
      status: StoryStatus.PUBLISHED,
      createdAt: new Date(),
      save: jest.fn().mockResolvedValue(undefined),
    };
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(doc),
    });
    friendsService.getFeedAuthorIds.mockResolvedValue([userId, otherId]);

    await service.getStoryAndRecordView(otherId, storyId);
    expect(doc.viewers).toHaveLength(1);
    await service.getStoryAndRecordView(otherId, storyId);
    expect(doc.viewers).toHaveLength(1);
  });
});
