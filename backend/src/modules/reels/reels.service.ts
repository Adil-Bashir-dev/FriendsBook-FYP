import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  POST_TEXT_MAX_LENGTH,
  VIDEO_MAX_DURATION_SECONDS,
} from '../../common/constants/content.constants';
import { CategoryStatus } from '../../common/constants/interest.constants';
import { CategorizationService } from '../categorization/categorization.service';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import { ReelComment, ReelCommentDocument } from './schemas/reel-comment.schema';
import { ReelShare, ReelShareDocument } from './schemas/reel-share.schema';
import { Reel, ReelDocument, ReelStatus } from './schemas/reel.schema';

@Injectable()
export class ReelsService {
  constructor(
    @InjectModel(Reel.name) private readonly reelModel: Model<ReelDocument>,
    @InjectModel(ReelComment.name)
    private readonly commentModel: Model<ReelCommentDocument>,
    @InjectModel(ReelShare.name)
    private readonly shareModel: Model<ReelShareDocument>,
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
    private readonly moderationService: ModerationService,
    private readonly mediaService: MediaService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly categorizationService: CategorizationService,
  ) {}

  async createReel(
    authorId: string,
    caption: string,
    file: Express.Multer.File | undefined,
    durationSeconds?: number,
  ) {
    if (!file) {
      throw new BadRequestException('A reel video file is required.');
    }

    const text = (caption || '').trim();
    if (text.length > POST_TEXT_MAX_LENGTH) {
      throw new BadRequestException(
        `Reel caption cannot exceed ${POST_TEXT_MAX_LENGTH} characters.`,
      );
    }

    if (
      durationSeconds !== undefined &&
      durationSeconds > VIDEO_MAX_DURATION_SECONDS
    ) {
      throw new BadRequestException(
        `Reel cannot exceed ${VIDEO_MAX_DURATION_SECONDS} seconds.`,
      );
    }

    const preflight = await this.moderationService.evaluateForPublish({
      contentType: 'reel',
      text,
      hasVideo: true,
      authorId,
    });
    if (preflight.outcome !== 'PUBLISH') {
      throw new BadRequestException({
        message: preflight.message,
        moderation: {
          outcome: preflight.outcome,
          verdict: preflight.verdict,
          reason: preflight.reason,
          queueId: preflight.queueId,
          videoBlocked: preflight.videoBlocked ?? false,
        },
      });
    }

    const [stored] = await this.mediaService.saveUploads([file], {
      allowImages: false,
      allowVideo: true,
    });
    if (!stored || stored.kind !== 'video') {
      throw new BadRequestException('A valid reel video file is required.');
    }

    const decision = await this.moderationService.evaluateForPublish({
      contentType: 'reel',
      text,
      mediaUrls: [stored.url],
      hasVideo: true,
      authorId,
    });

    if (decision.outcome === 'REJECT') {
      // Kept (hidden) for the moderation record; never shown anywhere.
      if (!decision.videoBlocked) {
        const rejected = await this.reelModel.create({
          authorId: new Types.ObjectId(authorId),
          caption: text,
          videoUrl: stored.url,
          likes: [],
          views: 0,
          isDeleted: false,
          status: ReelStatus.REJECTED,
        });
        await this.moderationService.attachContentId(
          decision.queueId,
          rejected._id.toString(),
        );
      }
      throw new BadRequestException({
        message: decision.message,
        moderation: {
          outcome: decision.outcome,
          verdict: decision.verdict,
          reason: decision.reason,
          queueId: decision.queueId,
        },
      });
    }

    if (decision.outcome === 'HOLD_PENDING') {
      const pending = await this.reelModel.create({
        authorId: new Types.ObjectId(authorId),
        caption: text,
        videoUrl: stored.url,
        likes: [],
        views: 0,
        isDeleted: false,
        status: ReelStatus.PENDING_MODERATION,
      });
      await this.moderationService.attachContentId(
        decision.queueId,
        pending._id.toString(),
      );
      return {
        message: decision.message,
        moderation: {
          outcome: decision.outcome,
          verdict: decision.verdict,
          reason: decision.reason,
          queueId: decision.queueId,
        },
        reel: await this.toReelDto(pending, authorId),
      };
    }

    const created = await this.reelModel.create({
      authorId: new Types.ObjectId(authorId),
      caption: text,
      videoUrl: stored.url,
      likes: [],
      views: 0,
      isDeleted: false,
      status: ReelStatus.PUBLISHED,
    });
    // Topic detection runs in the background and never delays or blocks the upload.
    this.categorizationService.kick();

    return {
      message: 'Reel published.',
      reel: await this.toReelDto(created, authorId),
    };
  }

  async listReels(viewerId: string, limit = 20, skip = 0) {
    return this.getFeedReels(viewerId, limit, skip);
  }

  async getFeedReels(viewerId: string, limit = 20, skip = 0) {
    const authorIds = await this.friendsService.getViewableProfileIds(
      viewerId,
      await this.friendsService.getFeedAuthorIds(viewerId),
    );
    const objectIds = [...authorIds].map((id) => new Types.ObjectId(id));
    const safeLimit = Math.min(Math.max(limit, 1), 50);
    const safeSkip = Math.max(skip, 0);

    const reels = await this.reelModel
      .find({
        authorId: { $in: objectIds },
        isDeleted: false,
        status: ReelStatus.PUBLISHED,
      })
      .sort({ createdAt: -1 })
      .skip(safeSkip)
      .limit(safeLimit)
      .exec();

    return {
      reels: await Promise.all(reels.map((r) => this.toReelDto(r, viewerId))),
      limit: safeLimit,
      skip: safeSkip,
    };
  }

  async listAuthorReels(viewerId: string, authorId: string) {
    await this.friendsService.assertCanViewProfile(
      viewerId,
      authorId,
      'You cannot view these reels.',
    );
    const reels = await this.reelModel
      .find({
        authorId: new Types.ObjectId(authorId),
        isDeleted: false,
        status: ReelStatus.PUBLISHED,
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .exec();
    return {
      reels: await Promise.all(reels.map((r) => this.toReelDto(r, viewerId))),
    };
  }

  async likeReel(userId: string, reelId: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    await this.assertCanViewReel(userId, reel);
    if (reel.authorId.toString() === userId) {
      throw new BadRequestException('You cannot like your own reel.');
    }
    const uid = new Types.ObjectId(userId);
    const newLike = !reel.likes.some((id) => id.equals(uid));
    if (newLike) {
      reel.likes.push(uid);
      await reel.save();
    }
    const dto = await this.toReelDto(reel, userId);
    this.emitEngagement(reel, dto, undefined, newLike ? userId : undefined);
    return { message: 'Reel liked.', reel: dto };
  }

  /** Takes a like back. Unliking something that is not liked changes nothing. */
  async unlikeReel(userId: string, reelId: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    await this.assertCanViewReel(userId, reel);
    const uid = new Types.ObjectId(userId);
    const updated = await this.reelModel
      .findOneAndUpdate(
        { _id: reel._id, likes: uid },
        { $pull: { likes: uid } },
        { returnDocument: 'after' },
      )
      .exec();
    const dto = await this.toReelDto(updated ?? reel, userId);
    if (updated) this.emitEngagement(updated, dto);
    return { message: 'Like removed.', reel: dto };
  }

  async listLikers(viewerId: string, reelId: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    await this.assertCanViewReel(viewerId, reel);
    const users = await this.usersService.findByIds(
      reel.likes.map((id) => id.toString()),
    );
    return { users: users.map((user) => this.usersService.toPublicUser(user)) };
  }

  async listSharers(viewerId: string, reelId: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    await this.assertCanViewReel(viewerId, reel);
    const shares = await this.shareModel
      .find({ reelId: reel._id })
      .sort({ createdAt: -1 })
      .exec();
    const users = await this.usersService.findByIds(
      shares.map((share) => share.sharerId.toString()),
    );
    const byId = new Map(users.map((user) => [user._id.toString(), user]));
    return {
      shares: shares.map((share) => {
        const user = byId.get(share.sharerId.toString());
        return {
          id: share._id.toString(),
          createdAt: share.createdAt,
          user: user ? this.usersService.toPublicUser(user) : null,
        };
      }),
    };
  }

  async shareReel(userId: string, reelId: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    await this.assertCanViewReel(userId, reel);
    if (reel.authorId.toString() === userId) {
      throw new BadRequestException('You cannot share your own reel.');
    }
    let share;
    try {
      share = await this.shareModel.create({
        sharerId: new Types.ObjectId(userId),
        reelId: reel._id,
      });
    } catch {
      const existing = await this.shareModel
        .findOne({
          sharerId: new Types.ObjectId(userId),
          reelId: reel._id,
        })
        .exec();
      if (!existing) {
        throw new BadRequestException('Unable to share this reel.');
      }
      return {
        message: 'Reel shared.',
        duplicate: true,
        reel: await this.toReelDto(reel, userId),
      };
    }
    const dto = await this.toReelDto(reel, userId);
    this.emitEngagement(reel, dto, userId);
    return { message: 'Reel shared.', reel: dto };
  }

  async listComments(viewerId: string, reelId: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    await this.assertCanViewReel(viewerId, reel);
    const comments = await this.commentModel
      .find({ reelId: reel._id, isDeleted: false })
      .sort({ createdAt: 1 })
      .exec();
    const authors = await this.usersService.findByIds(
      comments.map((comment) => comment.authorId.toString()),
    );
    const map = new Map(authors.map((user) => [user._id.toString(), user]));
    return {
      comments: comments.map((comment) => ({
        id: comment._id.toString(),
        reelId,
        authorId: comment.authorId.toString(),
        author: map.has(comment.authorId.toString())
          ? this.usersService.toPublicUser(map.get(comment.authorId.toString())!)
          : null,
        content: comment.content,
        createdAt: comment.createdAt,
        updatedAt: comment.updatedAt,
      })),
    };
  }

  async addComment(userId: string, reelId: string, content: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    await this.assertCanViewReel(userId, reel);
    if (reel.authorId.toString() === userId) {
      throw new BadRequestException('You cannot comment on your own reel.');
    }
    const text = content.trim();
    if (!text) {
      throw new BadRequestException('Comment cannot be empty.');
    }
    const decision = await this.moderationService.evaluateForPublish({
      contentType: 'comment',
      text,
    });
    if (decision.outcome !== 'PUBLISH') {
      throw new BadRequestException({
        message:
          decision.outcome === 'HOLD_PENDING'
            ? 'Comment moderation is temporarily unavailable. Please try again shortly.'
            : decision.message,
      });
    }
    const created = await this.commentModel.create({
      reelId: reel._id,
      authorId: new Types.ObjectId(userId),
      content: text,
      isDeleted: false,
    });
    reel.commentCount = (reel.commentCount || 0) + 1;
    await reel.save();
    const author = await this.usersService.findById(userId);
    const comment = {
      id: created._id.toString(),
      reelId,
      authorId: userId,
      author: author ? this.usersService.toPublicUser(author) : null,
      content: created.content,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
    const dto = await this.toReelDto(reel, userId);
    this.emitEngagement(reel, dto);
    this.emitComment(reel, comment, dto.commentCount);
    return { message: 'Comment published.', comment, reel: dto };
  }

  async deleteReel(userId: string, reelId: string) {
    if (!Types.ObjectId.isValid(reelId)) {
      throw new BadRequestException('Invalid reel id.');
    }
    const reel = await this.reelModel.findById(reelId).exec();
    if (!reel || reel.status !== ReelStatus.PUBLISHED) {
      throw new NotFoundException('Reel not found.');
    }
    if (reel.authorId.toString() !== userId) {
      throw new ForbiddenException('You can only delete your own reels.');
    }
    if (reel.isDeleted) {
      return { message: 'Reel already deleted.' };
    }
    reel.isDeleted = true;
    await reel.save();
    await this.shareModel.deleteMany({ reelId: reel._id }).exec();
    const audience = await this.friendsService.getContentAudienceIds(userId);
    audience.push(userId);
    this.notificationsGateway.emitToUsers(audience, 'reel:deleted', {
      reelId: reel._id.toString(),
    });
    return { message: 'Reel deleted.' };
  }

  private async assertCanViewReel(viewerId: string, reel: ReelDocument) {
    await this.friendsService.assertCanViewProfile(
      viewerId,
      reel.authorId.toString(),
      'You cannot view this reel.',
    );
  }

  private emitEngagement(
    reel: ReelDocument,
    dto: { likeCount: number; commentCount: number; shareCount: number; likes: string[] },
    sharerId?: string,
    likedBy?: string,
  ) {
    void this.friendsService
      .getContentAudienceIds(reel.authorId.toString())
      .then((audience) => {
        audience.push(reel.authorId.toString());
        this.notificationsGateway.emitToUsers(audience, 'reel:engagement', {
          reelId: reel._id.toString(),
          likeCount: dto.likeCount,
          commentCount: dto.commentCount,
          shareCount: dto.shareCount,
          likes: dto.likes,
          sharerId,
          authorId: reel.authorId.toString(),
          likedBy,
        });
      })
      .catch(() => undefined);
  }

  private emitComment(
    reel: ReelDocument,
    comment: { id: string },
    commentCount: number,
  ) {
    void this.friendsService
      .getContentAudienceIds(reel.authorId.toString())
      .then((audience) => {
        audience.push(reel.authorId.toString());
        this.notificationsGateway.emitToUsers(audience, 'reel:comment', {
          reelId: reel._id.toString(),
          comment,
          commentCount,
        });
      })
      .catch(() => undefined);
  }

  private async getPublishedReelOrThrow(reelId: string) {
    if (!Types.ObjectId.isValid(reelId)) {
      throw new BadRequestException('Invalid reel id.');
    }
    const reel = await this.reelModel.findById(reelId).exec();
    if (!reel || reel.isDeleted || reel.status !== ReelStatus.PUBLISHED) {
      throw new NotFoundException('Reel not found.');
    }
    return reel;
  }

  /** Shown under the reel in the feed. Only looked up when there is something to show. */
  private async latestComment(reel: ReelDocument) {
    if (!reel.commentCount) return null;
    const comment = await this.commentModel
      .findOne({ reelId: reel._id, isDeleted: false })
      .sort({ createdAt: -1 })
      .exec();
    if (!comment) return null;
    const author = await this.usersService.findById(comment.authorId.toString());
    return {
      id: comment._id.toString(),
      authorId: comment.authorId.toString(),
      author: author ? this.usersService.toPublicUser(author) : null,
      content: comment.content,
      createdAt: comment.createdAt,
    };
  }

  async toReelDto(reel: ReelDocument, viewerId?: string) {
    const author = await this.usersService.findById(reel.authorId.toString());
    const likes = reel.likes.map((id) => id.toString());
    const shareCount = await this.shareModel.countDocuments({ reelId: reel._id }).exec();
    const viewerHasShared = viewerId
      ? Boolean(
          await this.shareModel
            .exists({
              reelId: reel._id,
              sharerId: new Types.ObjectId(viewerId),
            })
            .exec(),
        )
      : false;
    return {
      id: reel._id.toString(),
      authorId: reel.authorId.toString(),
      author: author ? this.usersService.toPublicUser(author) : null,
      caption: reel.caption,
      videoUrl: reel.videoUrl,
      likes,
      likeCount: likes.length,
      commentCount: reel.commentCount || 0,
      latestComment: await this.latestComment(reel),
      shareCount,
      viewerHasLiked: viewerId ? likes.includes(viewerId) : false,
      viewerHasShared,
      status: reel.status,
      category: reel.category ?? null,
      categoryStatus: reel.categoryStatus ?? CategoryStatus.PENDING,
      createdAt: reel.createdAt,
      updatedAt: reel.updatedAt,
    };
  }
}
