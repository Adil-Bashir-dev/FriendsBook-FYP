import { BadRequestException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CategorizationService } from '../categorization/categorization.service';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import { ReelsService } from './reels.service';
import { ReelComment } from './schemas/reel-comment.schema';
import { ReelShare } from './schemas/reel-share.schema';
import { Reel, ReelStatus } from './schemas/reel.schema';

describe('ReelsService', () => {
  let service: ReelsService;
  let moderationService: { evaluateForPublish: jest.Mock; attachContentId: jest.Mock };
  let mediaService: { saveUploads: jest.Mock };
  let reelModel: { create: jest.Mock };

  beforeEach(async () => {
    reelModel = {
      create: jest.fn().mockImplementation(async (doc) => ({
        ...doc,
        _id: new Types.ObjectId(),
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    };
    mediaService = {
      saveUploads: jest.fn().mockResolvedValue([
        {
          url: 'http://localhost:3000/uploads/reel.mp4',
          mimeType: 'video/mp4',
          size: 1000,
          kind: 'video',
        },
      ]),
    };
    moderationService = {
      evaluateForPublish: jest.fn().mockResolvedValue({
        outcome: 'PUBLISH',
        verdict: 'SAFE',
        reason: 'ok',
        message: 'ok',
        queueId: new Types.ObjectId().toString(),
      }),
      attachContentId: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReelsService,
        { provide: getModelToken(Reel.name), useValue: reelModel },
        {
          provide: getModelToken(ReelComment.name),
          useValue: { find: jest.fn(), create: jest.fn() },
        },
        {
          provide: getModelToken(ReelShare.name),
          useValue: {
            countDocuments: jest.fn().mockReturnValue({ exec: async () => 0 }),
            exists: jest.fn().mockReturnValue({ exec: async () => null }),
          },
        },
        { provide: NotificationsGateway, useValue: { emitToUsers: jest.fn() } },
        { provide: UsersService, useValue: { findById: jest.fn().mockResolvedValue(null) } },
        { provide: FriendsService, useValue: {} },
        { provide: CategorizationService, useValue: { kick: jest.fn() } },
        { provide: ModerationService, useValue: moderationService },
        { provide: MediaService, useValue: mediaService },
      ],
    }).compile();

    service = module.get(ReelsService);
  });

  it('publishes a reel when moderation passes', async () => {
    const result = await service.createReel(
      new Types.ObjectId().toString(),
      'my reel',
      { mimetype: 'video/mp4', originalname: 'r.mp4', buffer: Buffer.from('x') } as Express.Multer.File,
    );

    expect(result.message).toMatch(/published/i);
    expect(reelModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: ReelStatus.PUBLISHED,
        caption: 'my reel',
      }),
    );
    expect(moderationService.evaluateForPublish).toHaveBeenCalledTimes(2);
  });

  it('rejects unsafe reel captions before upload', async () => {
    moderationService.evaluateForPublish.mockResolvedValueOnce({
      outcome: 'REJECT',
      verdict: 'UNSAFE',
      reason: 'unsafe',
      message: 'blocked',
      queueId: new Types.ObjectId().toString(),
    });

    await expect(
      service.createReel(
        new Types.ObjectId().toString(),
        'hate speech',
        { mimetype: 'video/mp4', originalname: 'r.mp4', buffer: Buffer.from('x') } as Express.Multer.File,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mediaService.saveUploads).not.toHaveBeenCalled();
  });
});
