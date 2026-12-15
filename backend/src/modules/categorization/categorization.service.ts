import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CategoryStatus } from '../../common/constants/interest.constants';
import {
  imageDataUrl,
  isVideoUrl,
  sampleVideoFrames,
} from '../moderation/media/moderation-media';
import { Post, PostDocument, PostStatus } from '../posts/schemas/post.schema';
import { Reel, ReelDocument } from '../reels/schemas/reel.schema';
import {
  CategoryAiClient,
  CategoryAiUnavailableError,
} from './category-ai.client';

/** Images or video frames sent per item; enough to recognise a topic. */
const MAX_IMAGES = 4;
/** An item being worked on is left alone for this long, in case the server stops midway. */
const LEASE_MS = 5 * 60 * 1000;
const SERVICE_PAUSE_MS = 5 * 60 * 1000;
const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;

type Item = {
  _id: Types.ObjectId;
  categoryAttempts?: number;
  text: string;
  mediaUrls: string[];
};

/** The fields of a post or a reel that matter here. */
type StoredItem = {
  _id: Types.ObjectId;
  categoryAttempts?: number;
  content?: string;
  mediaUrls?: string[];
  caption?: string;
  videoUrl?: string;
};

type CategorizedModel = Pick<
  Model<PostDocument>,
  'findOneAndUpdate' | 'updateOne' | 'updateMany'
>;

/**
 * Assigns a topic to every published post and reel, after and independently of moderation.
 * Works through a queue held on the documents themselves, so uploads made before this
 * feature, uploads approved late by moderation and failed attempts are all picked up.
 */
@Injectable()
export class CategorizationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CategorizationService.name);
  private readonly models: CategorizedModel[];
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private runAgain = false;
  private pausedUntil = 0;

  constructor(
    @InjectModel(Post.name) postModel: Model<PostDocument>,
    @InjectModel(Reel.name) reelModel: Model<ReelDocument>,
    private readonly ai: CategoryAiClient,
    private readonly configService: ConfigService,
  ) {
    this.models = [postModel, reelModel as unknown as CategorizedModel];
  }

  onModuleInit() {
    if (!this.ai.isConfigured()) {
      this.logger.warn(
        'No AI key for categorization (AI_CATEGORY_API_KEY or OPENAI_API_KEY): new posts and reels stay pending.',
      );
      return;
    }
    const interval =
      this.configService.get<number>('categorization.retryIntervalMs') ?? 60000;
    if (interval <= 0) return;
    this.timer = setInterval(() => this.kick(), interval);
    this.timer.unref?.();
    void this.retryFailedNow().then(() => this.kick());
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Starts processing in the background; safe to call after every upload. */
  kick() {
    void this.runOnce().catch((error: unknown) => {
      this.logger.warn(`Categorization run failed: ${this.messageOf(error)}`);
    });
  }

  /** Processes everything due. Returns how many items were categorized. */
  async runOnce(): Promise<number> {
    if (!this.ai.isConfigured() || Date.now() < this.pausedUntil) return 0;
    if (this.running) {
      this.runAgain = true;
      return 0;
    }
    this.running = true;
    let completed = 0;
    try {
      do {
        this.runAgain = false;
        for (const model of this.models) {
          let item = await this.claim(model);
          while (item) {
            if (await this.process(model, item)) completed += 1;
            if (Date.now() < this.pausedUntil) return completed;
            item = await this.claim(model);
          }
        }
      } while (this.runAgain);
    } finally {
      this.running = false;
    }
    return completed;
  }

  private async claim(model: CategorizedModel): Promise<Item | null> {
    const now = new Date();
    const doc = (await model
      .findOneAndUpdate(
        {
          status: PostStatus.PUBLISHED,
          isDeleted: false,
          // Also matches content created before categories existed.
          categoryStatus: { $ne: CategoryStatus.COMPLETED },
          $or: [
            { categoryNextAttemptAt: { $exists: false } },
            { categoryNextAttemptAt: { $lte: now } },
          ],
        },
        {
          $set: {
            categoryStatus: CategoryStatus.PENDING,
            categoryNextAttemptAt: new Date(now.getTime() + LEASE_MS),
          },
          $inc: { categoryAttempts: 1 },
        },
        // Newest first: fresh uploads should not wait behind a backlog.
        { sort: { _id: -1 }, returnDocument: 'after', timestamps: false },
      )
      .exec()) as unknown as StoredItem | null;
    if (!doc) return null;
    return {
      _id: doc._id,
      categoryAttempts: doc.categoryAttempts,
      text: (doc.content || doc.caption || '').trim(),
      mediaUrls: doc.videoUrl ? [doc.videoUrl] : (doc.mediaUrls ?? []),
    };
  }

  private async process(model: CategorizedModel, item: Item) {
    try {
      const images = await this.collectImages(item);
      const category = await this.ai.classify(item.text, images);
      await model
        .updateOne(
          { _id: item._id },
          {
            $set: {
              category,
              categoryStatus: CategoryStatus.COMPLETED,
              categorizedAt: new Date(),
            },
            $unset: { categoryNextAttemptAt: 1 },
          },
          { timestamps: false },
        )
        .exec();
      return true;
    } catch (error) {
      const unavailable = error instanceof CategoryAiUnavailableError;
      const delay = unavailable
        ? SERVICE_PAUSE_MS
        : Math.min(
            60000 * 2 ** Math.min(item.categoryAttempts ?? 1, 10),
            MAX_BACKOFF_MS,
          );
      if (unavailable) this.pausedUntil = Date.now() + SERVICE_PAUSE_MS;
      await model
        .updateOne(
          { _id: item._id },
          {
            $set: {
              categoryStatus: CategoryStatus.FAILED,
              categoryNextAttemptAt: new Date(Date.now() + delay),
            },
            // An outage says nothing about this item, so it does not count against it.
            ...(unavailable ? { $inc: { categoryAttempts: -1 } } : {}),
          },
          { timestamps: false },
        )
        .exec();
      this.logger.warn(
        `Could not categorize ${item._id.toString()}, will retry: ${this.messageOf(error)}`,
      );
      return false;
    }
  }

  private async collectImages(item: Item) {
    const images: string[] = [];
    let mediaError: unknown;
    for (const url of item.mediaUrls.slice(0, MAX_IMAGES)) {
      try {
        if (isVideoUrl(url)) {
          images.push(...(await sampleVideoFrames(url, MAX_IMAGES)));
        } else {
          images.push(await imageDataUrl(url));
        }
      } catch (error) {
        mediaError = error;
      }
    }
    // Unreadable media can still be sorted by its caption; with neither there is nothing to judge.
    if (!images.length && !item.text) {
      throw mediaError instanceof Error
        ? mediaError
        : new Error('Nothing to analyse');
    }
    return images;
  }

  /** A restart usually follows a fix (new key, restored files), so do not sit out old delays. */
  private async retryFailedNow() {
    try {
      for (const model of this.models) {
        await model
          .updateMany(
            { categoryStatus: CategoryStatus.FAILED },
            { $unset: { categoryNextAttemptAt: 1 } },
            { timestamps: false },
          )
          .exec();
      }
    } catch (error) {
      this.logger.warn(
        `Could not reset failed items: ${this.messageOf(error)}`,
      );
    }
  }

  private messageOf(error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }
}
