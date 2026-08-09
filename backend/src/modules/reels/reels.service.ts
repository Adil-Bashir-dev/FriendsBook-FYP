import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { VIDEO_MAX_DURATION_SECONDS } from '../../common/constants/content.constants';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import { Reel, ReelDocument, ReelStatus } from './schemas/reel.schema';

@Injectable()
export class ReelsService {
  constructor(
    @InjectModel(Reel.name) private readonly reelModel: Model<ReelDocument>,
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
    private readonly mediaService: MediaService,
    private readonly moderationService: ModerationService,
    private readonly notificationsGateway: NotificationsGateway,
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

    if (
      durationSeconds !== undefined &&
      durationSeconds > VIDEO_MAX_DURATION_SECONDS
    ) {
      throw new BadRequestException(
        `Reel cannot exceed ${VIDEO_MAX_DURATION_SECONDS} seconds.`,
      );
    }

    const [media] = await this.mediaService.saveUploads([file], {
      allowImages: false,
      allowVideo: true,
    });

    await this.moderationService.moderateContent({
      contentType: 'reel',
      text: caption,
      mediaUrls: [media.url],
    });

    const created = await this.reelModel.create({
      authorId: new Types.ObjectId(authorId),
      caption: (caption || '').trim(),
      videoUrl: media.url,
      likes: [],
      views: 0,
      isDeleted: false,
      status: ReelStatus.PUBLISHED,
    });

    const dto = await this.toReelDto(created, authorId);
    const audience = await this.friendsService.getContentAudienceIds(authorId);
    this.notificationsGateway.emitToUsers(audience, 'feed:new_post', {
      itemType: 'reel',
      reel: dto,
    });

    return { message: 'Reel published successfully', reel: dto };
  }

  async listReels(viewerId: string, limit = 20, skip = 0) {
    return this.getFeedReels(viewerId, limit, skip);
  }

  async getFeedReels(viewerId: string, limit = 20, skip = 0) {
    const authorIds = await this.friendsService.getFeedAuthorIds(viewerId);
    const objectIds = authorIds.map((id) => new Types.ObjectId(id));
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

  async likeReel(userId: string, reelId: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    const uid = new Types.ObjectId(userId);
    const liked = reel.likes.some((id) => id.equals(uid));
    if (liked) {
      reel.likes = reel.likes.filter((id) => !id.equals(uid));
    } else {
      reel.likes.push(uid);
    }
    await reel.save();
    return {
      message: liked ? 'Like removed.' : 'Reel liked.',
      reel: await this.toReelDto(reel, userId),
    };
  }

  async viewReel(userId: string, reelId: string) {
    const reel = await this.getPublishedReelOrThrow(reelId);
    reel.views += 1;
    await reel.save();
    return { message: 'View recorded.', reel: await this.toReelDto(reel, userId) };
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

  private async toReelDto(reel: ReelDocument, viewerId?: string) {
    const author = await this.usersService.findById(reel.authorId.toString());
    const likes = reel.likes.map((id) => id.toString());
    return {
      id: reel._id.toString(),
      authorId: reel.authorId.toString(),
      author: author ? this.usersService.toPublicUser(author) : null,
      caption: reel.caption,
      videoUrl: reel.videoUrl,
      likes,
      likeCount: likes.length,
      views: reel.views,
      viewerHasLiked: viewerId ? likes.includes(viewerId) : false,
      status: reel.status,
      createdAt: reel.createdAt,
      updatedAt: reel.updatedAt,
    };
  }
}
