import {
  ForbiddenException,
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  AI_MODERATION_PROVIDER_TOKEN,
  DEFAULT_MODERATION_CONFIDENCE_THRESHOLD,
  DEFAULT_MODERATION_TIMEOUT_MS,
} from '../../common/constants/moderation.constants';
import { Post, PostDocument, PostStatus } from '../posts/schemas/post.schema';
import { Reel, ReelDocument, ReelStatus } from '../reels/schemas/reel.schema';
import { Story, StoryDocument } from '../stories/schemas/story.schema';
import { ModerationEnforcementService } from './moderation-enforcement.service';
import type {
  AiModerationCheckInput,
  AiModerationProvider,
  AiProviderResult,
} from './providers/ai-moderation.provider';
import {
  ModerationContentType,
  ModerationFlaggedBy,
  ModerationQueue,
  ModerationQueueDocument,
  ModerationQueueStatus,
  ModerationVerdict,
} from './schemas/moderation-queue.schema';

export type ModerationOutcome = 'PUBLISH' | 'REJECT' | 'HOLD_PENDING';

export type ModerationDecision = {
  outcome: ModerationOutcome;
  /** Raw provider verdict when available (LOW_CONFIDENCE kept for audit). */
  verdict: ModerationVerdict | null;
  confidenceScore: number | null;
  reason: string;
  message: string;
  queueId: string | null;
  /** True when video moderation is not available (D4=C). */
  videoBlocked?: boolean;
  /** Provider categories behind a rejection (e.g. "hate"). */
  categories?: string[];
};

@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);
  private readonly timeoutMs: number;
  private readonly mediaTimeoutMs: number;
  private readonly confidenceThreshold: number;
  private readonly moderationProviderName: string;
  private readonly videoModerationEnabled: boolean;

  constructor(
    @Inject(AI_MODERATION_PROVIDER_TOKEN)
    private readonly provider: AiModerationProvider,
    @InjectModel(ModerationQueue.name)
    private readonly queueModel: Model<ModerationQueueDocument>,
    @InjectModel(Post.name)
    private readonly postModel: Model<PostDocument>,
    @InjectModel(Reel.name)
    private readonly reelModel: Model<ReelDocument>,
    @InjectModel(Story.name)
    private readonly storyModel: Model<StoryDocument>,
    private readonly configService: ConfigService,
    @Optional()
    private readonly enforcement?: ModerationEnforcementService,
  ) {
    this.timeoutMs =
      this.configService.get<number>('moderation.timeoutMs') ??
      DEFAULT_MODERATION_TIMEOUT_MS;
    this.mediaTimeoutMs = Math.max(
      this.timeoutMs,
      this.configService.get<number>('moderation.mediaTimeoutMs') ?? 60000,
    );
    this.confidenceThreshold =
      this.configService.get<number>('moderation.confidenceThreshold') ??
      DEFAULT_MODERATION_CONFIDENCE_THRESHOLD;
    this.moderationProviderName = (
      this.configService.get<string>('moderation.provider') ?? 'mock'
    ).toLowerCase();
    // OpenAI checks sampled video frames, so video is moderated rather than blocked.
    this.videoModerationEnabled =
      this.moderationProviderName === 'mock' ||
      this.moderationProviderName === 'openai' ||
      this.configService.get<boolean>('moderation.videoEnabled') === true;
  }

  private shouldBlockVideoPublish(input: {
    contentType: string;
    hasVideo?: boolean;
  }): boolean {
    const hasVideo =
      input.contentType === 'reel' ||
      input.contentType === 'video' ||
      Boolean(input.hasVideo);
    if (!hasVideo) return false;
    return !this.videoModerationEnabled;
  }

  /**
   * Legacy pass-through-compatible entry used by older call sites.
   * Prefer evaluateForPublish / evaluateAndRecord in M5.
   */
  async moderateContent(input: {
    contentType: 'post' | 'comment' | 'image' | 'reel' | 'video' | 'story';
    text?: string;
    mediaUrls?: string[];
  }) {
    const decision = await this.evaluateForPublish({
      ...input,
      hasVideo: input.contentType === 'reel' || input.contentType === 'video',
      flaggedBy: ModerationFlaggedBy.AI,
    });
    return {
      verdict:
        decision.outcome === 'PUBLISH'
          ? 'SAFE'
          : decision.outcome === 'HOLD_PENDING'
            ? 'UNAVAILABLE'
            : 'UNSAFE',
      confidenceScore: decision.confidenceScore ?? 0,
      reason: decision.reason,
    };
  }

  /**
   * Run provider (with timeout), map LOW_CONFIDENCE → reject (D5),
   * persist ModerationQueue audit row (D14), return publish decision.
   */
  async evaluateForPublish(input: {
    contentType: 'post' | 'comment' | 'image' | 'reel' | 'video' | 'story';
    text?: string;
    mediaUrls?: string[];
    hasVideo?: boolean;
    contentId?: string;
    flaggedBy?: ModerationFlaggedBy;
    /** Author to hold accountable. Without it a rejection is only recorded (chat, comments). */
    authorId?: string;
  }): Promise<ModerationDecision> {
    if (this.shouldBlockVideoPublish(input)) {
      const queue = await this.queueModel.create({
        contentId: input.contentId
          ? new Types.ObjectId(input.contentId)
          : undefined,
        contentType:
          input.contentType === 'comment'
            ? ModerationContentType.COMMENT
            : input.contentType === 'image'
              ? ModerationContentType.IMAGE
              : ModerationContentType.REEL,
        contentUrl: input.mediaUrls?.[0],
        verdict: ModerationVerdict.UNSAFE,
        confidenceScore: 100,
        status: ModerationQueueStatus.COMPLETED,
        flaggedBy: input.flaggedBy ?? ModerationFlaggedBy.AI,
        reason:
          'Video moderation is not enabled; set AI_MODERATION_PROVIDER=mock or AI_MODERATION_VIDEO_ENABLED=true with a configured external provider.',
      });
      return {
        outcome: 'REJECT',
        verdict: ModerationVerdict.UNSAFE,
        confidenceScore: 100,
        reason: queue.reason,
        message:
          'Video moderation is not available yet. Reel/video publishing is blocked until a video-capable provider is configured.',
        queueId: queue._id.toString(),
        videoBlocked: true,
      };
    }

    const checkInput: AiModerationCheckInput = {
      contentType: input.contentType,
      text: input.text,
      mediaUrls: input.mediaUrls,
      hasVideo:
        input.contentType === 'reel' ||
        input.contentType === 'video' ||
        Boolean(input.hasVideo),
    };

    const providerResult = await this.runProviderWithTimeout(
      checkInput,
      input.mediaUrls?.length ? this.mediaTimeoutMs : this.timeoutMs,
    );

    if (providerResult.status === 'API_UNAVAILABLE') {
      const queue = await this.queueModel.create({
        contentId: input.contentId
          ? new Types.ObjectId(input.contentId)
          : undefined,
        contentType: this.toContentType(input.contentType),
        contentUrl: input.mediaUrls?.[0],
        status: ModerationQueueStatus.PENDING,
        flaggedBy: input.flaggedBy ?? ModerationFlaggedBy.AI,
        reason: providerResult.reason,
      });
      return {
        outcome: 'HOLD_PENDING',
        verdict: null,
        confidenceScore: null,
        reason: providerResult.reason,
        message: 'Your content is under review and will be published shortly.',
        queueId: queue._id.toString(),
      };
    }

    let verdict = providerResult.verdict as ModerationVerdict;
    let confidence = providerResult.confidenceScore;
    let reason = providerResult.reason;

    // Map provider LOW_CONFIDENCE below threshold → reject path (D5=C, D13=A)
    const treatAsUnsafe =
      verdict === ModerationVerdict.UNSAFE ||
      verdict === ModerationVerdict.LOW_CONFIDENCE ||
      (typeof confidence === 'number' && confidence < this.confidenceThreshold);

    if (treatAsUnsafe) {
      if (verdict === ModerationVerdict.SAFE) {
        verdict = ModerationVerdict.LOW_CONFIDENCE;
      }
      const queue = await this.queueModel.create({
        contentId: input.contentId
          ? new Types.ObjectId(input.contentId)
          : undefined,
        contentType: this.toContentType(input.contentType),
        contentUrl: input.mediaUrls?.join(',') || undefined,
        verdict,
        confidenceScore: confidence,
        status: ModerationQueueStatus.COMPLETED,
        flaggedBy: input.flaggedBy ?? ModerationFlaggedBy.AI,
        reason:
          verdict === ModerationVerdict.LOW_CONFIDENCE
            ? `${reason} (treated as rejected: confidence < ${this.confidenceThreshold})`
            : reason,
      });
      const categories = providerResult.categories ?? [];
      await this.enforceRejection({
        authorId: input.authorId,
        queueId: queue._id.toString(),
        contentType: this.toContentType(input.contentType),
        contentId: input.contentId,
        verdict,
        confidenceScore: confidence,
        categories,
        categoryScores: providerResult.categoryScores ?? {},
        reason: queue.reason,
        mediaUrls: input.mediaUrls ?? [],
      });
      return {
        outcome: 'REJECT',
        verdict,
        confidenceScore: confidence,
        reason: queue.reason,
        message:
          'Your content was flagged and could not be posted. Please review our community guidelines.',
        queueId: queue._id.toString(),
        categories,
      };
    }

    const queue = await this.queueModel.create({
      contentId: input.contentId
        ? new Types.ObjectId(input.contentId)
        : undefined,
      contentType: this.toContentType(input.contentType),
      contentUrl: input.mediaUrls?.[0],
      verdict: ModerationVerdict.SAFE,
      confidenceScore: confidence,
      status: ModerationQueueStatus.COMPLETED,
      flaggedBy: input.flaggedBy ?? ModerationFlaggedBy.AI,
      reason,
    });

    return {
      outcome: 'PUBLISH',
      verdict: ModerationVerdict.SAFE,
      confidenceScore: confidence,
      reason,
      message: 'Content published successfully',
      queueId: queue._id.toString(),
    };
  }

  /**
   * Attach contentId to an existing queue row after a pending post is created.
   */
  async attachContentId(queueId: string | null, contentId: string) {
    if (!queueId || !Types.ObjectId.isValid(queueId)) return;
    await this.queueModel
      .updateOne(
        { _id: new Types.ObjectId(queueId) },
        { $set: { contentId: new Types.ObjectId(contentId) } },
      )
      .exec();
    await this.enforcement?.attachContent(queueId, contentId);
  }

  /**
   * Re-checks content that was held because the provider was unavailable (one queue row).
   * Returns HOLD_PENDING again if the provider is still unavailable; never approves on failure.
   */
  async resolvePending(params: {
    queueId: string;
    authorId: string;
    contentId: string;
    input: AiModerationCheckInput;
  }): Promise<ModerationOutcome> {
    const queueId = new Types.ObjectId(params.queueId);
    if (this.shouldBlockVideoPublish(params.input)) {
      await this.queueModel
        .updateOne({ _id: queueId }, { $unset: { lockedUntil: 1 } })
        .exec();
      return 'HOLD_PENDING';
    }
    const result = await this.runProviderWithTimeout(
      params.input,
      params.input.mediaUrls?.length ? this.mediaTimeoutMs : this.timeoutMs,
    );
    if (result.status === 'API_UNAVAILABLE') {
      await this.queueModel
        .updateOne(
          { _id: queueId },
          { $set: { reason: result.reason }, $unset: { lockedUntil: 1 } },
        )
        .exec();
      return 'HOLD_PENDING';
    }

    const { verdict, unsafe } = this.classify(result);
    const reason =
      verdict === ModerationVerdict.LOW_CONFIDENCE
        ? `${result.reason} (treated as rejected: confidence < ${this.confidenceThreshold})`
        : result.reason;
    await this.queueModel
      .updateOne(
        { _id: queueId },
        {
          $set: {
            verdict,
            confidenceScore: result.confidenceScore,
            status: ModerationQueueStatus.COMPLETED,
            reason,
          },
          $unset: { lockedUntil: 1 },
        },
      )
      .exec();
    if (!unsafe) return 'PUBLISH';

    await this.enforceRejection({
      authorId: params.authorId,
      queueId: params.queueId,
      contentType: this.toContentType(params.input.contentType),
      contentId: params.contentId,
      verdict,
      confidenceScore: result.confidenceScore,
      categories: result.categories ?? [],
      categoryScores: result.categoryScores ?? {},
      reason,
      mediaUrls: params.input.mediaUrls ?? [],
    });
    return 'REJECT';
  }

  /** Same rule as evaluateForPublish: UNSAFE, LOW_CONFIDENCE or low confidence all reject. */
  private classify(result: Extract<AiProviderResult, { status: 'OK' }>) {
    let verdict = result.verdict as ModerationVerdict;
    const unsafe =
      verdict === ModerationVerdict.UNSAFE ||
      verdict === ModerationVerdict.LOW_CONFIDENCE ||
      (typeof result.confidenceScore === 'number' &&
        result.confidenceScore < this.confidenceThreshold);
    if (unsafe && verdict === ModerationVerdict.SAFE) {
      verdict = ModerationVerdict.LOW_CONFIDENCE;
    }
    return { verdict, unsafe };
  }

  private async enforceRejection(
    params: Omit<
      Parameters<ModerationEnforcementService['enforce']>[0],
      'authorId'
    > & {
      authorId?: string;
    },
  ) {
    if (!this.enforcement || !params.authorId) return;
    try {
      await this.enforcement.enforce({ ...params, authorId: params.authorId });
    } catch (error) {
      // The content stays rejected either way; only the follow-up action failed.
      this.logger.error(
        `Moderation enforcement failed for queue ${params.queueId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async recordSafeForContent(params: {
    contentId: string;
    contentType: ModerationContentType;
    confidenceScore: number;
    reason: string;
  }) {
    return this.queueModel.create({
      contentId: new Types.ObjectId(params.contentId),
      contentType: params.contentType,
      verdict: ModerationVerdict.SAFE,
      confidenceScore: params.confidenceScore,
      status: ModerationQueueStatus.COMPLETED,
      flaggedBy: ModerationFlaggedBy.AI,
      reason: params.reason,
    });
  }

  /**
   * Report re-scan (D7=A): queue + AI check; UNSAFE → soft-hide post.
   */
  async rescanReportedPost(params: {
    postId: string;
    text: string;
    mediaUrls: string[];
    mediaType: string;
    reporterReason: string;
  }) {
    const hasVideo = params.mediaType === 'video';
    const decision = await this.evaluateForPublish({
      contentType: hasVideo ? 'video' : 'post',
      text: params.text,
      mediaUrls: params.mediaUrls,
      hasVideo,
      contentId: params.postId,
      flaggedBy: ModerationFlaggedBy.USER,
    });

    // Ensure report reason is retained on the latest queue item
    if (decision.queueId) {
      await this.queueModel
        .updateOne(
          { _id: new Types.ObjectId(decision.queueId) },
          {
            $set: {
              reason: `${params.reporterReason} | ${decision.reason}`,
              flaggedBy: ModerationFlaggedBy.USER,
            },
          },
        )
        .exec();
    }

    let hidden = false;
    if (decision.outcome === 'REJECT') {
      await this.postModel
        .updateOne(
          { _id: new Types.ObjectId(params.postId) },
          { $set: { isDeleted: true } },
        )
        .exec();
      hidden = true;
    }

    return { decision, hidden };
  }

  async getStatusForUser(contentId: string, userId: string) {
    if (!Types.ObjectId.isValid(contentId)) {
      throw new NotFoundException('Content not found.');
    }

    const post = await this.postModel.findById(contentId).exec();
    const reel = post ? null : await this.reelModel.findById(contentId).exec();
    const story =
      post || reel ? null : await this.storyModel.findById(contentId).exec();

    if (!post && !reel && !story) {
      throw new NotFoundException('Content not found.');
    }

    const ownerId = (post ?? reel ?? story)!.authorId.toString();
    if (ownerId !== userId) {
      throw new ForbiddenException(
        'You can only view moderation status for your own content.',
      );
    }

    const latest = await this.queueModel
      .findOne({ contentId: new Types.ObjectId(contentId) })
      .sort({ createdAt: -1 })
      .exec();

    const contentType = post ? 'post' : reel ? 'reel' : 'story';
    const contentStatus = post
      ? post.status
      : reel
        ? reel.status
        : story!.status;
    const isDeleted = post ? post.isDeleted : reel ? reel.isDeleted : false;

    return {
      contentId,
      contentType,
      contentStatus,
      isDeleted,
      moderation: latest
        ? {
            queueId: latest._id.toString(),
            status: latest.status,
            verdict: latest.verdict ?? null,
            confidenceScore: latest.confidenceScore ?? null,
            reason: latest.reason,
            flaggedBy: latest.flaggedBy,
            createdAt: latest.createdAt,
          }
        : null,
    };
  }

  private toContentType(
    type: 'post' | 'comment' | 'image' | 'reel' | 'video' | 'story',
  ): ModerationContentType {
    if (type === 'comment') return ModerationContentType.COMMENT;
    if (type === 'image') return ModerationContentType.IMAGE;
    if (type === 'story') return ModerationContentType.STORY;
    if (type === 'reel' || type === 'video') return ModerationContentType.REEL;
    return ModerationContentType.POST;
  }

  private async runProviderWithTimeout(
    input: AiModerationCheckInput,
    timeoutMs = this.timeoutMs,
  ): Promise<AiProviderResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.provider.check(input),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error('AI_MODERATION_TIMEOUT'));
          }, timeoutMs);
        }),
      ]);
    } catch {
      return {
        status: 'API_UNAVAILABLE' as const,
        reason: `AI moderation timed out or failed after ${timeoutMs}ms`,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
