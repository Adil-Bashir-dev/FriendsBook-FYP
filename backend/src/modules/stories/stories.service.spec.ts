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
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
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
    findOneAndUpdate: jest.Mock;
  };
  let notificationsService: { createNotification: jest.Mock };
  let mediaService: { saveUploads: jest.Mock; deleteStoredUpload: jest.Mock };
  let moderationService: {
    evaluateForPublish: jest.Mock;
    attachContentId: jest.Mock;
  };
  let friendsService: {
    getFeedAuthorIds: jest.Mock;
    getContentAudienceIds: jest.Mock;
    getFriendIds: jest.Mock;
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
      findOneAndUpdate: jest.fn(),
    };
    notificationsService = { createNotification: jest.fn().mockResolvedValue({}) };
    mediaService = {
      saveUploads: jest.fn().mockResolvedValue([
        { url: 'http://localhost/uploads/a.png', mimeType: 'image/png', size: 1024, kind: 'image' },
      ]),
      deleteStoredUpload: jest.fn().mockResolvedValue(undefined),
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
      getFriendIds: jest.fn().mockResolvedValue([userId, otherId]),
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
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();

    service = module.get(StoriesService);
  });

  it('rejects empty story upload', async () => {
    await expect(service.createStory(userId, undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  function mp4WithDuration(seconds: number) {
    const timescale = 1000;
    const payload = Buffer.alloc(20);
    payload.writeUInt32BE(timescale, 12);
    payload.writeUInt32BE(Math.round(seconds * timescale), 16);
    const mvhd = Buffer.alloc(8 + payload.length);
    mvhd.writeUInt32BE(mvhd.length, 0);
    mvhd.write('mvhd', 4, 4, 'latin1');
    payload.copy(mvhd, 8);
    const moov = Buffer.alloc(8 + mvhd.length);
    moov.writeUInt32BE(moov.length, 0);
    moov.write('moov', 4, 4, 'latin1');
    mvhd.copy(moov, 8);
    return moov;
  }

  it('rejects video stories over 10MB', async () => {
    await expect(
      service.createStory(userId, {
        mimetype: 'video/mp4',
        size: 11 * 1024 * 1024,
        originalname: 'v.mp4',
        buffer: mp4WithDuration(5),
      } as Express.Multer.File),
    ).rejects.toThrow(/10MB/i);
    expect(mediaService.saveUploads).not.toHaveBeenCalled();
  });

  it('rejects video stories longer than 30 seconds', async () => {
    await expect(
      service.createStory(
        userId,
        {
          mimetype: 'video/mp4',
          size: 1000,
          originalname: 'v.mp4',
          buffer: mp4WithDuration(31),
        } as Express.Multer.File,
        { durationSeconds: 5 },
      ),
    ).rejects.toThrow(/30 seconds/i);
    expect(mediaService.saveUploads).not.toHaveBeenCalled();
  });

  it('creates a text story without media', async () => {
    storyModel.create.mockImplementation(async (doc) => ({
      ...doc,
      _id: new Types.ObjectId(storyId),
      viewers: [],
      createdAt: new Date(),
    }));
    const result = await service.createStory(userId, undefined, {
      caption: 'Hello from a text story',
      backgroundColor: '#0f766e',
    });
    expect(mediaService.saveUploads).not.toHaveBeenCalled();
    expect(result.story.mediaType).toBe(StoryMediaType.TEXT);
    expect(result.story.caption).toBe('Hello from a text story');
    expect(result.story.backgroundColor).toBe('#0f766e');
    expect(result.story.expiresAt).toBeTruthy();
  });

  it('creates an image story with a caption', async () => {
    storyModel.create.mockImplementation(async (doc) => ({
      ...doc,
      _id: new Types.ObjectId(storyId),
      viewers: [],
      createdAt: new Date(),
    }));
    const result = await service.createStory(userId, pngFile, {
      caption: 'Sunset',
    });
    expect(result.story.mediaType).toBe(StoryMediaType.IMAGE);
    expect(result.story.caption).toBe('Sunset');
    expect(result.story.backgroundColor).toBe('');
  });

  it('creates a short video story with a caption', async () => {
    mediaService.saveUploads.mockResolvedValue([
      {
        url: 'http://localhost/uploads/clip.mp4',
        mimeType: 'video/mp4',
        size: 1000,
        kind: 'video',
      },
    ]);
    storyModel.create.mockImplementation(async (doc) => ({
      ...doc,
      _id: new Types.ObjectId(storyId),
      viewers: [],
      createdAt: new Date(),
    }));
    const result = await service.createStory(
      userId,
      {
        mimetype: 'video/mp4',
        size: 1000,
        originalname: 'clip.mp4',
        buffer: mp4WithDuration(12),
      } as Express.Multer.File,
      { caption: 'Clip', durationSeconds: 12 },
    );
    expect(result.story.mediaType).toBe(StoryMediaType.VIDEO);
    expect(result.story.caption).toBe('Clip');
    expect(result.story.durationSeconds).toBe(12);
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledWith(
      [otherId],
      'story:new',
      expect.objectContaining({ authorId: userId }),
    );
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

  it('rejects UNSAFE, keeping only a hidden REJECTED story record', async () => {
    storyModel.create.mockResolvedValueOnce({ _id: new Types.ObjectId() });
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
    expect(storyModel.create).toHaveBeenCalledTimes(1);
    expect(storyModel.create.mock.calls[0][0]).toMatchObject({ status: 'REJECTED' });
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
    friendsService.getFriendIds.mockResolvedValue([userId, otherId]);

    await service.getStoryAndRecordView(otherId, storyId);
    expect(doc.viewers).toHaveLength(1);
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledTimes(1);
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledWith(
      [userId],
      'story:view',
      expect.objectContaining({ storyId, authorId: userId, viewerCount: 1 }),
    );
    await service.getStoryAndRecordView(otherId, storyId);
    expect(doc.viewers).toHaveLength(1);
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledTimes(1);
  });

  it('rejects viewing a story when the viewer is not a friend', async () => {
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(storyId),
        authorId: new Types.ObjectId(userId),
        status: StoryStatus.PUBLISHED,
        expiresAt: new Date(Date.now() + 100000),
        viewers: [],
        save: jest.fn(),
      }),
    });
    friendsService.getFriendIds.mockResolvedValueOnce([]);

    await expect(
      service.getStoryAndRecordView(otherId, storyId),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deletes the owner story, its media, and broadcasts story:deleted', async () => {
    const doc = {
      _id: new Types.ObjectId(storyId),
      authorId: new Types.ObjectId(userId),
      mediaUrl: 'http://localhost:3000/uploads/clip.mp4',
      mediaType: StoryMediaType.VIDEO,
      viewers: [],
      expiresAt: new Date(Date.now() + 100000),
      status: StoryStatus.PUBLISHED,
      deleteOne: jest.fn().mockResolvedValue(undefined),
    };
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(doc),
    });

    const result = await service.deleteStory(userId, storyId);

    expect(mediaService.deleteStoredUpload).toHaveBeenCalledWith(doc.mediaUrl);
    expect(doc.deleteOne).toHaveBeenCalledTimes(1);
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledWith(
      [otherId, userId],
      'story:deleted',
      { storyId, authorId: userId },
    );
    expect(result).toEqual({
      message: 'Story deleted.',
      storyId,
      authorId: userId,
    });
  });

  it('rejects deleting another user story', async () => {
    const doc = {
      _id: new Types.ObjectId(storyId),
      authorId: new Types.ObjectId(userId),
      mediaUrl: 'http://localhost:3000/uploads/a.png',
      deleteOne: jest.fn(),
    };
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(doc),
    });

    await expect(service.deleteStory(otherId, storyId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(doc.deleteOne).not.toHaveBeenCalled();
    expect(mediaService.deleteStoredUpload).not.toHaveBeenCalled();
    expect(notificationsGateway.emitToUsers).not.toHaveBeenCalled();
  });

  it('returns not found when the story does not exist', async () => {
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(service.deleteStory(userId, storyId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects an invalid story id', async () => {
    await expect(service.deleteStory(userId, 'not-an-id')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storyModel.findById).not.toHaveBeenCalled();
  });

  function publishedStory(extra: Record<string, unknown> = {}) {
    return {
      _id: new Types.ObjectId(storyId),
      authorId: new Types.ObjectId(userId),
      mediaUrl: 'http://localhost/uploads/a.png',
      mediaType: StoryMediaType.IMAGE,
      caption: '',
      backgroundColor: '',
      viewers: [
        { userId: new Types.ObjectId(otherId), viewedAt: new Date() },
      ],
      likes: [] as Types.ObjectId[],
      expiresAt: new Date(Date.now() + 100000),
      status: StoryStatus.PUBLISHED,
      createdAt: new Date(),
      save: jest.fn(),
      ...extra,
    };
  }

  it('lets a friend like a story once and notifies the owner', async () => {
    const doc = publishedStory();
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(doc),
    });
    const liked = publishedStory({ likes: [new Types.ObjectId(otherId)] });
    storyModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(liked),
    });
    usersService.findById.mockImplementation(async (id: string) => ({
      _id: new Types.ObjectId(id),
      fullName: id === otherId ? 'Friend' : 'Author',
    }));

    const result = await service.likeStory(otherId, storyId);

    expect(result.alreadyLiked).toBe(false);
    expect(result.story.likedByMe).toBe(true);
    expect(notificationsService.createNotification).toHaveBeenCalledTimes(1);
    expect(notificationsService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: userId,
        actorId: otherId,
        type: NotificationType.LIKE,
        referenceId: storyId,
        message: 'Friend liked your story.',
      }),
    );
    expect(notificationsGateway.emitToUsers).toHaveBeenCalledWith(
      [userId, otherId],
      'story:like',
      expect.objectContaining({ storyId, userId: otherId, liked: true }),
    );
  });

  it('does not notify or emit when the story was already liked', async () => {
    const doc = publishedStory({ likes: [new Types.ObjectId(otherId)] });
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(doc),
    });
    storyModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    const result = await service.likeStory(otherId, storyId);

    expect(result.alreadyLiked).toBe(true);
    expect(result.story.likedByMe).toBe(true);
    expect(notificationsService.createNotification).not.toHaveBeenCalled();
    expect(notificationsGateway.emitToUsers).not.toHaveBeenCalled();
  });

  it('rejects a like from someone who is not a friend', async () => {
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(publishedStory()),
    });
    friendsService.getFriendIds.mockResolvedValueOnce([]);

    await expect(service.likeStory(otherId, storyId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(storyModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(notificationsService.createNotification).not.toHaveBeenCalled();
  });

  it('rejects liking your own story', async () => {
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(publishedStory()),
    });

    await expect(service.likeStory(userId, storyId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storyModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('marks viewers who liked the story', async () => {
    const doc = publishedStory({ likes: [new Types.ObjectId(otherId)] });
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(doc),
    });
    usersService.findByIds.mockResolvedValue([
      { _id: new Types.ObjectId(otherId), fullName: 'Friend' },
    ]);

    const result = await service.listViewers(userId, storyId);

    expect(result.viewers).toEqual([
      expect.objectContaining({ userId: otherId, liked: true }),
    ]);
  });
});
