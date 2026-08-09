import { BadRequestException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { FriendsService } from '../friends/friends.service';
import { ModerationService } from '../moderation/moderation.service';
import { UsersService } from '../users/users.service';
import { ReelsService } from './reels.service';
import { Reel } from './schemas/reel.schema';

describe('ReelsService', () => {
  let service: ReelsService;
  let moderationService: { evaluateForPublish: jest.Mock };
  let reelModel: { create: jest.Mock };

  beforeEach(async () => {
    reelModel = { create: jest.fn() };
    moderationService = {
      evaluateForPublish: jest.fn().mockResolvedValue({
        outcome: 'REJECT',
        verdict: 'UNSAFE',
        reason: 'video blocked',
        message: 'Video moderation is not available yet.',
        queueId: new Types.ObjectId().toString(),
        videoBlocked: true,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReelsService,
        { provide: getModelToken(Reel.name), useValue: reelModel },
        { provide: UsersService, useValue: {} },
        { provide: FriendsService, useValue: {} },
        { provide: ModerationService, useValue: moderationService },
      ],
    }).compile();

    service = module.get(ReelsService);
  });

  it('blocks reel publishing and never persists a Reel (D4=C)', async () => {
    await expect(
      service.createReel(
        new Types.ObjectId().toString(),
        'my reel',
        { mimetype: 'video/mp4', originalname: 'r.mp4' } as Express.Multer.File,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(reelModel.create).not.toHaveBeenCalled();
    expect(moderationService.evaluateForPublish).toHaveBeenCalledWith(
      expect.objectContaining({ contentType: 'reel', hasVideo: true }),
    );
  });
});
