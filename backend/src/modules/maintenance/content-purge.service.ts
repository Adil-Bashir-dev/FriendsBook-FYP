import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Comment, CommentDocument } from '../posts/schemas/comment.schema';
import { Post, PostDocument } from '../posts/schemas/post.schema';
import { Reel, ReelDocument } from '../reels/schemas/reel.schema';

const DEFAULT_PURGE_MS = 30 * 24 * 60 * 60 * 1000;
const PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class ContentPurgeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ContentPurgeService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly configService: ConfigService,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Reel.name) private readonly reelModel: Model<ReelDocument>,
    @InjectModel(Comment.name)
    private readonly commentModel: Model<CommentDocument>,
  ) {}

  onModuleInit() {
    void this.purgeSoftDeletedContent();
    this.timer = setInterval(() => {
      void this.purgeSoftDeletedContent();
    }, PURGE_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async purgeSoftDeletedContent() {
    const purgeAfterMs =
      this.configService.get<number>('content.softDeletePurgeMs') ??
      DEFAULT_PURGE_MS;
    const cutoff = new Date(Date.now() - purgeAfterMs);

    const [posts, reels, comments] = await Promise.all([
      this.postModel.deleteMany({
        isDeleted: true,
        updatedAt: { $lt: cutoff },
      }),
      this.reelModel.deleteMany({
        isDeleted: true,
        updatedAt: { $lt: cutoff },
      }),
      this.commentModel.deleteMany({
        isDeleted: true,
        updatedAt: { $lt: cutoff },
      }),
    ]);

    const total =
      (posts.deletedCount ?? 0) +
      (reels.deletedCount ?? 0) +
      (comments.deletedCount ?? 0);
    if (total > 0) {
      this.logger.log(
        `Purged soft-deleted content older than ${purgeAfterMs}ms: posts=${posts.deletedCount}, reels=${reels.deletedCount}, comments=${comments.deletedCount}`,
      );
    }
  }
}
