import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Post,
  PostDocument,
  PostMediaType,
  PostStatus,
} from '../posts/schemas/post.schema';
import { Reel, ReelDocument, ReelStatus } from '../reels/schemas/reel.schema';
import {
  Story,
  StoryDocument,
  StoryMediaType,
  StoryStatus,
} from '../stories/schemas/story.schema';
import { ModerationEnforcementService } from './moderation-enforcement.service';
import { ModerationOutcome, ModerationService } from './moderation.service';
import type { AiModerationCheckInput } from './providers/ai-moderation.provider';
import {
  ModerationContentType,
  ModerationQueue,
  ModerationQueueDocument,
  ModerationQueueStatus,
} from './schemas/moderation-queue.schema';

const MAX_ATTEMPTS = 50;
const LOCK_MS = 5 * 60 * 1000;
const BATCH = 10;

type PendingContent = {
  kind: 'post' | 'reel' | 'story';
  authorId: string;
  input: AiModerationCheckInput;
  setStatus: (status: 'PUBLISHED' | 'REJECTED') => Promise<void>;
};

/**
 * Content held because the moderation provider was unavailable stays hidden until this
 * re-check gets a real result: published if safe, rejected and enforced if not.
 */
@Injectable()
export class ModerationRetryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ModerationRetryService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    @InjectModel(ModerationQueue.name)
    private readonly queueModel: Model<ModerationQueueDocument>,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Reel.name) private readonly reelModel: Model<ReelDocument>,
    @InjectModel(Story.name) private readonly storyModel: Model<StoryDocument>,
    private readonly moderationService: ModerationService,
    private readonly enforcement: ModerationEnforcementService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    const interval =
      this.configService.get<number>('moderation.retryIntervalMs') ?? 120000;
    if (!interval || interval <= 0) return;
    this.timer = setInterval(() => {
      void this.runOnce().catch((error: unknown) => {
        this.logger.warn(
          `Moderation re-check failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    }, interval);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Processes a small batch of held items. Returns how many were decided. */
  async runOnce() {
    if (this.running) return 0;
    this.running = true;
    let decided = 0;
    try {
      for (let i = 0; i < BATCH; i += 1) {
        const now = new Date();
        const queue = await this.queueModel
          .findOneAndUpdate(
            {
              status: ModerationQueueStatus.PENDING,
              contentId: { $exists: true },
              retryAttempts: { $lt: MAX_ATTEMPTS },
              $or: [
                { lockedUntil: { $exists: false } },
                { lockedUntil: { $lt: now } },
              ],
            },
            {
              $set: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
              $inc: { retryAttempts: 1 },
            },
            { sort: { createdAt: 1 }, returnDocument: 'after' },
          )
          .exec();
        if (!queue) break;
        if (await this.recheck(queue)) decided += 1;
      }
    } finally {
      this.running = false;
    }
    return decided;
  }

  private async recheck(queue: ModerationQueueDocument) {
    const contentId = queue.contentId!.toString();
    const content = await this.loadPending(queue.contentType, contentId);
    if (!content) {
      await this.queueModel
        .updateOne(
          { _id: queue._id },
          {
            $set: {
              status: ModerationQueueStatus.COMPLETED,
              reason: `${queue.reason} | content no longer awaiting moderation`,
            },
            $unset: { lockedUntil: 1 },
          },
        )
        .exec();
      return false;
    }

    const outcome: ModerationOutcome =
      await this.moderationService.resolvePending({
        queueId: queue._id.toString(),
        authorId: content.authorId,
        contentId,
        input: content.input,
      });
    if (outcome === 'HOLD_PENDING') return false;

    const published = outcome === 'PUBLISH';
    await content.setStatus(published ? 'PUBLISHED' : 'REJECTED');
    this.enforcement.notifyAuthor(content.authorId, {
      contentId,
      contentType: content.kind,
      status: published ? 'published' : 'rejected',
      message: published
        ? `Your ${content.kind} passed review and is now published.`
        : `Your ${content.kind} was removed because it did not meet the Community Guidelines.`,
    });
    return true;
  }

  private async loadPending(
    type: ModerationContentType,
    id: string,
  ): Promise<PendingContent | null> {
    const _id = new Types.ObjectId(id);
    if (type === ModerationContentType.STORY) {
      const story = await this.storyModel
        .findOne({ _id, status: StoryStatus.PENDING_MODERATION })
        .exec();
      if (!story) return null;
      return {
        kind: 'story',
        authorId: story.authorId.toString(),
        input: {
          contentType: 'story',
          text: story.caption || '',
          mediaUrls: story.mediaUrl ? [story.mediaUrl] : [],
          hasVideo: story.mediaType === StoryMediaType.VIDEO,
        },
        setStatus: async (status) => {
          await this.storyModel
            .updateOne(
              { _id, status: StoryStatus.PENDING_MODERATION },
              {
                $set: {
                  status:
                    status === 'PUBLISHED'
                      ? StoryStatus.PUBLISHED
                      : StoryStatus.REJECTED,
                },
              },
            )
            .exec();
        },
      };
    }
    if (type === ModerationContentType.REEL) {
      const reel = await this.reelModel
        .findOne({
          _id,
          status: ReelStatus.PENDING_MODERATION,
          isDeleted: false,
        })
        .exec();
      if (reel) {
        return {
          kind: 'reel',
          authorId: reel.authorId.toString(),
          input: {
            contentType: 'reel',
            text: reel.caption || '',
            mediaUrls: reel.videoUrl ? [reel.videoUrl] : [],
            hasVideo: true,
          },
          setStatus: async (status) => {
            await this.reelModel
              .updateOne(
                { _id, status: ReelStatus.PENDING_MODERATION },
                {
                  $set: {
                    status:
                      status === 'PUBLISHED'
                        ? ReelStatus.PUBLISHED
                        : ReelStatus.REJECTED,
                  },
                },
              )
              .exec();
          },
        };
      }
      // Video posts are recorded with the reel content type too.
    }
    const post = await this.postModel
      .findOne({ _id, status: PostStatus.PENDING_MODERATION, isDeleted: false })
      .exec();
    if (!post) return null;
    const isVideo = post.mediaType === PostMediaType.VIDEO;
    return {
      kind: 'post',
      authorId: post.authorId.toString(),
      input: {
        contentType: isVideo
          ? 'video'
          : post.mediaType === PostMediaType.IMAGE
            ? 'image'
            : 'post',
        text: post.content || '',
        mediaUrls: post.mediaUrls || [],
        hasVideo: isVideo,
      },
      setStatus: async (status) => {
        await this.postModel
          .updateOne(
            { _id, status: PostStatus.PENDING_MODERATION },
            {
              $set: {
                status:
                  status === 'PUBLISHED'
                    ? PostStatus.PUBLISHED
                    : PostStatus.REJECTED,
              },
            },
          )
          .exec();
      },
    };
  }
}
