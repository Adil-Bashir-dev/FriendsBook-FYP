import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { AI_MODERATION_PROVIDER_TOKEN } from '../../common/constants/moderation.constants';
import { Post, PostStatus } from '../posts/schemas/post.schema';
import { Reel } from '../reels/schemas/reel.schema';
import { Story } from '../stories/schemas/story.schema';
import { ModerationService } from './moderation.service';
import {
  ModerationQueue,
  ModerationQueueStatus,
  ModerationVerdict,
} from './schemas/moderation-queue.schema';

describe('ModerationService', () => {
  let service: ModerationService;
  let provider: { check: jest.Mock; name: string };
  let queueModel: { create: jest.Mock; updateOne: jest.Mock; findOne: jest.Mock };
  let postModel: { findById: jest.Mock; updateOne: jest.Mock };
  let reelModel: { findById: jest.Mock };
  let storyModel: { findById: jest.Mock };

  const userId = new Types.ObjectId().toString();
  const contentId = new Types.ObjectId().toString();

  beforeEach(async () => {
    provider = { name: 'mock', check: jest.fn() };
    queueModel = {
      create: jest.fn().mockImplementation(async (doc) => ({
        ...doc,
        _id: new Types.ObjectId(),
        reason: doc.reason,
      })),
      updateOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      findOne: jest.fn(),
    };
    postModel = {
      findById: jest.fn(),
      updateOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
    };
    reelModel = { findById: jest.fn() };
    storyModel = { findById: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ModerationService,
        { provide: AI_MODERATION_PROVIDER_TOKEN, useValue: provider },
        { provide: getModelToken(ModerationQueue.name), useValue: queueModel },
        { provide: getModelToken(Post.name), useValue: postModel },
        { provide: getModelToken(Reel.name), useValue: reelModel },
        { provide: getModelToken(Story.name), useValue: storyModel },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'moderation.timeoutMs') return 50;
              if (key === 'moderation.confidenceThreshold') return 70;
              if (key === 'moderation.provider') return 'mock';
              if (key === 'moderation.videoEnabled') return false;
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    service = module.get(ModerationService);
  });

  it('publishes SAFE content and records a completed queue row (D14)', async () => {
    provider.check.mockResolvedValue({
      status: 'OK',
      verdict: 'SAFE',
      confidenceScore: 98,
      reason: 'ok',
    });

    const decision = await service.evaluateForPublish({
      contentType: 'post',
      text: 'Hello friends',
    });

    expect(decision.outcome).toBe('PUBLISH');
    expect(decision.verdict).toBe(ModerationVerdict.SAFE);
    expect(queueModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        verdict: ModerationVerdict.SAFE,
        status: ModerationQueueStatus.COMPLETED,
        confidenceScore: 98,
      }),
    );
  });

  it('rejects UNSAFE content without PUBLISH outcome', async () => {
    provider.check.mockResolvedValue({
      status: 'OK',
      verdict: 'UNSAFE',
      confidenceScore: 95,
      reason: 'hate speech',
    });

    const decision = await service.evaluateForPublish({
      contentType: 'post',
      text: 'bad',
    });

    expect(decision.outcome).toBe('REJECT');
    expect(decision.verdict).toBe(ModerationVerdict.UNSAFE);
    expect(decision.message).toMatch(/flagged/i);
  });

  it('treats LOW_CONFIDENCE as REJECT (D5=C)', async () => {
    provider.check.mockResolvedValue({
      status: 'OK',
      verdict: 'LOW_CONFIDENCE',
      confidenceScore: 55,
      reason: 'uncertain',
    });

    const decision = await service.evaluateForPublish({
      contentType: 'comment',
      text: 'maybe',
    });

    expect(decision.outcome).toBe('REJECT');
    expect(decision.verdict).toBe(ModerationVerdict.LOW_CONFIDENCE);
  });

  it('treats SAFE below confidence threshold as REJECT (D13)', async () => {
    provider.check.mockResolvedValue({
      status: 'OK',
      verdict: 'SAFE',
      confidenceScore: 40,
      reason: 'weak safe',
    });

    const decision = await service.evaluateForPublish({
      contentType: 'image',
      text: 'pic',
      mediaUrls: ['/uploads/a.jpg'],
    });

    expect(decision.outcome).toBe('REJECT');
    expect(decision.verdict).toBe(ModerationVerdict.LOW_CONFIDENCE);
  });

  it('fail-closes to HOLD_PENDING on provider unavailable (D2=A)', async () => {
    provider.check.mockResolvedValue({
      status: 'API_UNAVAILABLE',
      reason: 'down',
    });

    const decision = await service.evaluateForPublish({
      contentType: 'post',
      text: 'hello',
    });

    expect(decision.outcome).toBe('HOLD_PENDING');
    expect(queueModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: ModerationQueueStatus.PENDING }),
    );
  });

  it('fail-closes to HOLD_PENDING on timeout (D2/D3)', async () => {
    provider.check.mockImplementation(
      () => new Promise(() => undefined), // hang
    );

    const decision = await service.evaluateForPublish({
      contentType: 'post',
      text: 'slow',
    });

    expect(decision.outcome).toBe('HOLD_PENDING');
    expect(decision.reason).toMatch(/timed out/i);
  });

  it('allows mock provider to moderate reel/video captions', async () => {
    provider.check.mockResolvedValue({
      status: 'OK',
      verdict: 'SAFE',
      confidenceScore: 98,
      reason: 'ok',
    });

    const reelDecision = await service.evaluateForPublish({
      contentType: 'reel',
      text: 'dance',
      hasVideo: true,
    });
    expect(reelDecision.outcome).toBe('PUBLISH');
    expect(provider.check).toHaveBeenCalled();
  });

  it('blocks reel/video when external provider has video disabled', async () => {
    const config = {
      get: jest.fn((key: string) => {
        if (key === 'moderation.timeoutMs') return 50;
        if (key === 'moderation.confidenceThreshold') return 70;
        if (key === 'moderation.provider') return 'external';
        if (key === 'moderation.videoEnabled') return false;
        return undefined;
      }),
    };
    const externalService = new ModerationService(
      provider,
      queueModel as never,
      postModel as never,
      reelModel as never,
      storyModel as never,
      config as never,
    );

    const videoDecision = await externalService.evaluateForPublish({
      contentType: 'video',
      text: 'clip',
      hasVideo: true,
    });
    expect(videoDecision.outcome).toBe('REJECT');
    expect(videoDecision.videoBlocked).toBe(true);
    expect(provider.check).not.toHaveBeenCalled();
  });

  it('rescans reported post and soft-hides when UNSAFE (D7=A)', async () => {
    provider.check.mockResolvedValue({
      status: 'OK',
      verdict: 'UNSAFE',
      confidenceScore: 99,
      reason: 'explicit',
    });

    const { decision, hidden } = await service.rescanReportedPost({
      postId: contentId,
      text: 'reported body',
      mediaUrls: [],
      mediaType: 'none',
      reporterReason: 'spam',
    });

    expect(decision.outcome).toBe('REJECT');
    expect(hidden).toBe(true);
    expect(postModel.updateOne).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(contentId) },
      { $set: { isDeleted: true } },
    );
  });

  it('does not hide reported post when re-scan is SAFE', async () => {
    provider.check.mockResolvedValue({
      status: 'OK',
      verdict: 'SAFE',
      confidenceScore: 90,
      reason: 'ok',
    });

    const { hidden } = await service.rescanReportedPost({
      postId: contentId,
      text: 'fine post',
      mediaUrls: [],
      mediaType: 'none',
      reporterReason: 'mistake',
    });

    expect(hidden).toBe(false);
    expect(postModel.updateOne).not.toHaveBeenCalled();
  });

  it('status endpoint enforces ownership (D12=A)', async () => {
    postModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(contentId),
        authorId: new Types.ObjectId(userId),
        status: PostStatus.PENDING_MODERATION,
        isDeleted: false,
      }),
    });
    queueModel.findOne.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          status: ModerationQueueStatus.PENDING,
          reason: 'waiting',
          flaggedBy: 'ai',
          createdAt: new Date(),
        }),
      }),
    });

    const ok = await service.getStatusForUser(contentId, userId);
    expect(ok.contentStatus).toBe(PostStatus.PENDING_MODERATION);

    await expect(
      service.getStatusForUser(contentId, new Types.ObjectId().toString()),
    ).rejects.toBeInstanceOf(ForbiddenException);

    postModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    reelModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    storyModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(
      service.getStatusForUser(contentId, userId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
