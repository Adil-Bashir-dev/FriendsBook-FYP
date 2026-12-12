import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  STORY_IMAGE_MAX_BYTES,
  STORY_IMAGE_MIME_TYPES,
  STORY_TEXT_BACKGROUND_COLORS,
  STORY_TEXT_MAX_LENGTH,
  STORY_TTL_HOURS,
  STORY_VIDEO_MAX_BYTES,
  STORY_VIDEO_MAX_DURATION_SECONDS,
  STORY_VIDEO_MIME_TYPES,
} from '../../common/constants/content.constants';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { UsersService } from '../users/users.service';
import { readMp4DurationSeconds } from './mp4-duration';
import {
  Story,
  StoryDocument,
  StoryMediaType,
  StoryStatus,
} from './schemas/story.schema';

@Injectable()
export class StoriesService implements OnModuleInit {
  private readonly logger = new Logger(StoriesService.name);

  constructor(
    @InjectModel(Story.name) private readonly storyModel: Model<StoryDocument>,
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
    private readonly mediaService: MediaService,
    private readonly moderationService: ModerationService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly notificationsService: NotificationsService,
  ) {}

  async onModuleInit() {
    // Ensure TTL index exists; drop a non-TTL expiresAt index if one was created earlier.
    try {
      const indexes = await this.storyModel.collection.indexes();
      const expires = indexes.find(
        (idx) =>
          idx.key &&
          Object.keys(idx.key).length === 1 &&
          idx.key.expiresAt === 1,
      );
      if (
        expires &&
        expires.expireAfterSeconds === undefined &&
        typeof expires.name === 'string'
      ) {
        await this.storyModel.collection.dropIndex(expires.name);
      }
      await this.storyModel.syncIndexes();
    } catch (error) {
      this.logger.warn(
        `Story TTL index sync warning: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async createStory(
    authorId: string,
    file: Express.Multer.File | undefined,
    options: {
      caption?: string;
      durationSeconds?: number;
      backgroundColor?: string;
    } = {},
  ) {
    const caption = (options.caption ?? '').replace(/\s+/g, ' ').trim();
    if (caption.length > STORY_TEXT_MAX_LENGTH) {
      throw new BadRequestException(
        `Story text cannot exceed ${STORY_TEXT_MAX_LENGTH} characters.`,
      );
    }

    if (!file) {
      if (!caption) {
        throw new BadRequestException('Add story text, a photo, or a video.');
      }
      return this.saveStory({
        authorId,
        mediaUrl: '',
        mediaType: StoryMediaType.TEXT,
        caption,
        backgroundColor: this.resolveTextBackground(options.backgroundColor),
        moderationText: caption,
      });
    }

    const mime = file.mimetype || '';
    if (
      mime.startsWith('video/') ||
      (STORY_VIDEO_MIME_TYPES as readonly string[]).includes(mime)
    ) {
      if (!(STORY_VIDEO_MIME_TYPES as readonly string[]).includes(mime)) {
        throw new BadRequestException(
          'Use an MP4 video up to 30 seconds and 10MB.',
        );
      }
      if (file.size > STORY_VIDEO_MAX_BYTES) {
        throw new BadRequestException('Video exceeds 10MB limit.');
      }
      const durationSeconds = this.resolveVideoDuration(
        file,
        options.durationSeconds,
      );
      const [stored] = await this.mediaService.saveUploads([file], {
        allowImages: false,
        allowVideo: true,
        videoMimeTypes: STORY_VIDEO_MIME_TYPES,
        videoMaxBytes: STORY_VIDEO_MAX_BYTES,
      });
      return this.saveStory({
        authorId,
        mediaUrl: stored.url,
        mediaType: StoryMediaType.VIDEO,
        caption,
        durationSeconds,
        moderationText: [caption, file.originalname].filter(Boolean).join(' '),
      });
    }

    if (!(STORY_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
      throw new BadRequestException(
        'Unsupported format. Use JPG or PNG for stories.',
      );
    }
    if (file.size > STORY_IMAGE_MAX_BYTES) {
      throw new BadRequestException('Image exceeds 5MB limit.');
    }

    const [stored] = await this.mediaService.saveUploads([file], {
      allowImages: true,
      allowVideo: false,
      imageMimeTypes: STORY_IMAGE_MIME_TYPES,
      imageMaxBytes: STORY_IMAGE_MAX_BYTES,
    });

    return this.saveStory({
      authorId,
      mediaUrl: stored.url,
      mediaType: StoryMediaType.IMAGE,
      caption,
      moderationText: [caption, file.originalname].filter(Boolean).join(' '),
    });
  }

  private resolveVideoDuration(
    file: Express.Multer.File,
    clientDuration?: number,
  ) {
    const parsed = readMp4DurationSeconds(file.buffer);
    const reported = Number.isFinite(clientDuration) ? clientDuration : undefined;
    if (
      (parsed !== null && parsed > STORY_VIDEO_MAX_DURATION_SECONDS) ||
      (reported !== undefined && reported > STORY_VIDEO_MAX_DURATION_SECONDS)
    ) {
      throw new BadRequestException(
        `Video cannot exceed ${STORY_VIDEO_MAX_DURATION_SECONDS} seconds.`,
      );
    }
    const duration = parsed ?? reported;
    if (duration === undefined || !Number.isFinite(duration) || duration <= 0) {
      throw new BadRequestException(
        'Could not read the video duration. Use an MP4 up to 30 seconds.',
      );
    }
    return duration;
  }

  private async saveStory(params: {
    authorId: string;
    mediaUrl: string;
    mediaType: StoryMediaType;
    caption: string;
    backgroundColor?: string;
    durationSeconds?: number;
    moderationText: string;
  }) {
    const decision = await this.moderationService.evaluateForPublish({
      contentType: 'story',
      text: params.moderationText,
      mediaUrls: params.mediaUrl ? [params.mediaUrl] : [],
      hasVideo: params.mediaType === StoryMediaType.VIDEO,
      authorId: params.authorId,
    });

    if (decision.outcome === 'REJECT') {
      // Kept (hidden) for the moderation record; never shown anywhere.
      if (!decision.videoBlocked) {
        const rejected = await this.storyModel.create({
          authorId: new Types.ObjectId(params.authorId),
          mediaUrl: params.mediaUrl,
          mediaType: params.mediaType,
          caption: params.caption,
          backgroundColor: params.backgroundColor || '',
          ...(params.durationSeconds !== undefined
            ? { durationSeconds: params.durationSeconds }
            : {}),
          viewers: [],
          expiresAt: new Date(Date.now() + STORY_TTL_HOURS * 60 * 60 * 1000),
          status: StoryStatus.REJECTED,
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

    const expiresAt = new Date(Date.now() + STORY_TTL_HOURS * 60 * 60 * 1000);
    const status =
      decision.outcome === 'HOLD_PENDING'
        ? StoryStatus.PENDING_MODERATION
        : StoryStatus.PUBLISHED;

    const created = await this.storyModel.create({
      authorId: new Types.ObjectId(params.authorId),
      mediaUrl: params.mediaUrl,
      mediaType: params.mediaType,
      caption: params.caption,
      backgroundColor: params.backgroundColor || '',
      ...(params.durationSeconds !== undefined
        ? { durationSeconds: params.durationSeconds }
        : {}),
      viewers: [],
      expiresAt,
      status,
    });

    await this.moderationService.attachContentId(
      decision.queueId,
      created._id.toString(),
    );

    const dto = await this.toStoryDto(created, params.authorId);

    if (status === StoryStatus.PUBLISHED) {
      const audience = await this.friendIdsForStories(params.authorId);
      this.notificationsGateway.emitToUsers(audience, 'story:new', {
        story: dto,
        authorId: params.authorId,
      });
    }

    return {
      message:
        status === StoryStatus.PENDING_MODERATION
          ? decision.message
          : 'Story uploaded successfully',
      moderation: {
        outcome: decision.outcome,
        verdict: decision.verdict,
        reason: decision.reason,
        queueId: decision.queueId,
      },
      story: dto,
    };
  }

  /**
   * Active published stories for the viewer and their friends, grouped into one ring per author.
   */
  async listStoryRings(viewerId: string) {
    const authorIds = await this.storyVisibleAuthorIds(viewerId);
    const objectIds = authorIds.map((id) => new Types.ObjectId(id));
    const now = new Date();

    const stories = await this.storyModel
      .find({
        authorId: { $in: objectIds },
        status: StoryStatus.PUBLISHED,
        expiresAt: { $gt: now },
      })
      .sort({ createdAt: 1 })
      .exec();

    const byAuthor = new Map<string, StoryDocument[]>();
    for (const story of stories) {
      const key = story.authorId.toString();
      const list = byAuthor.get(key) ?? [];
      list.push(story);
      byAuthor.set(key, list);
    }

    const rings = await Promise.all(
      [...byAuthor.entries()].map(async ([authorId, segs]) => {
        const author = await this.usersService.findById(authorId);
        const segments = await Promise.all(
          segs.map((s) => this.toStoryDto(s, viewerId)),
        );
        const hasUnseen = segments.some((s) => !s.viewerHasViewed);
        return {
          authorId,
          author: author ? this.usersService.toPublicUser(author) : null,
          hasUnseen,
          storyCount: segments.length,
          stories: segments,
        };
      }),
    );

    // Own ring first, then unseen, then alphabetical by name
    rings.sort((a, b) => {
      if (a.authorId === viewerId) return -1;
      if (b.authorId === viewerId) return 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      const an = a.author?.fullName || '';
      const bn = b.author?.fullName || '';
      return an.localeCompare(bn);
    });

    return {
      rings,
      message: rings.length === 0 ? 'No stories to show' : undefined,
    };
  }

  async getStoryAndRecordView(viewerId: string, storyId: string) {
    const story = await this.getAccessiblePublishedStoryOrThrow(
      viewerId,
      storyId,
    );

    const already = story.viewers.some((v) => v.userId.toString() === viewerId);
    const authorId = story.authorId.toString();
    if (!already && authorId !== viewerId) {
      const viewedAt = new Date();
      story.viewers.push({
        userId: new Types.ObjectId(viewerId),
        viewedAt,
      });
      await story.save();

      const viewerUser = await this.usersService.findById(viewerId);
      this.notificationsGateway.emitToUsers([authorId], 'story:view', {
        storyId: story._id.toString(),
        authorId,
        viewerCount: story.viewers.length,
        viewer: {
          userId: viewerId,
          viewedAt,
          user: viewerUser ? this.usersService.toPublicUser(viewerUser) : null,
        },
      });
    }

    return {
      story: await this.toStoryDto(story, viewerId),
    };
  }

  async deleteStory(userId: string, storyId: string) {
    if (!Types.ObjectId.isValid(storyId)) {
      throw new BadRequestException('Invalid story id.');
    }

    const story = await this.storyModel.findById(storyId).exec();
    if (!story) {
      throw new NotFoundException('Story not found.');
    }

    const authorId = story.authorId.toString();
    if (authorId !== userId) {
      throw new ForbiddenException('You can only delete your own story.');
    }

    const audience = await this.friendIdsForStories(authorId);
    await this.mediaService.deleteStoredUpload(story.mediaUrl);
    await story.deleteOne();

    this.notificationsGateway.emitToUsers(
      [...audience, authorId],
      'story:deleted',
      { storyId, authorId },
    );

    return { message: 'Story deleted.', storyId, authorId };
  }

  /**
   * A friend can like a story once. A repeated request keeps the like and
   * does not send another notification or socket event.
   */
  async likeStory(userId: string, storyId: string) {
    const story = await this.getAccessiblePublishedStoryOrThrow(
      userId,
      storyId,
    );
    const authorId = story.authorId.toString();
    if (authorId === userId) {
      throw new BadRequestException('You cannot like your own story.');
    }

    const liked = await this.storyModel
      .findOneAndUpdate(
        {
          _id: story._id,
          likes: { $ne: new Types.ObjectId(userId) },
        },
        { $addToSet: { likes: new Types.ObjectId(userId) } },
        { returnDocument: 'after' },
      )
      .exec();

    if (!liked) {
      const dto = await this.toStoryDto(story, userId);
      return { story: { ...dto, likedByMe: true }, alreadyLiked: true };
    }

    const actor = await this.usersService.findById(userId);
    const name = actor?.fullName || 'Someone';
    try {
      await this.notificationsService.createNotification({
        recipientId: authorId,
        actorId: userId,
        type: NotificationType.LIKE,
        referenceId: liked._id.toString(),
        message: `${name} liked your story.`,
      });
    } catch (error) {
      this.logger.error(`Story like notification failed for ${storyId}`, error);
    }

    this.notificationsGateway.emitToUsers([authorId, userId], 'story:like', {
      storyId: liked._id.toString(),
      authorId,
      userId,
      liked: true,
    });

    return {
      story: await this.toStoryDto(liked, userId),
      alreadyLiked: false,
    };
  }

  async listViewers(ownerId: string, storyId: string) {
    if (!Types.ObjectId.isValid(storyId)) {
      throw new BadRequestException('Invalid story id.');
    }
    const story = await this.storyModel.findById(storyId).exec();
    if (!story || story.status !== StoryStatus.PUBLISHED) {
      throw new NotFoundException('Story not found.');
    }
    if (story.expiresAt.getTime() <= Date.now()) {
      throw new NotFoundException('Story not found.');
    }
    if (story.authorId.toString() !== ownerId) {
      throw new ForbiddenException(
        'Only the story owner can view the viewer list.',
      );
    }

    const viewerIds = story.viewers.map((v) => v.userId.toString());
    const users = await this.usersService.findByIds(viewerIds);
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    const likedIds = new Set((story.likes || []).map((id) => id.toString()));

    return {
      storyId,
      viewers: story.viewers.map((v) => {
        const id = v.userId.toString();
        const u = byId.get(id);
        return {
          userId: id,
          viewedAt: v.viewedAt,
          liked: likedIds.has(id),
          user: u ? this.usersService.toPublicUser(u) : null,
        };
      }),
    };
  }

  private async getAccessiblePublishedStoryOrThrow(
    viewerId: string,
    storyId: string,
  ) {
    if (!Types.ObjectId.isValid(storyId)) {
      throw new BadRequestException('Invalid story id.');
    }
    const story = await this.storyModel.findById(storyId).exec();
    if (
      !story ||
      story.status !== StoryStatus.PUBLISHED ||
      story.expiresAt.getTime() <= Date.now()
    ) {
      throw new NotFoundException('Story not found.');
    }

    const allowed = await this.storyVisibleAuthorIds(viewerId);
    if (!allowed.includes(story.authorId.toString())) {
      throw new ForbiddenException('You cannot view this story.');
    }
    return story;
  }

  private resolveTextBackground(color?: string) {
    const value = (color || '').trim().toLowerCase();
    if (!value) return STORY_TEXT_BACKGROUND_COLORS[0];
    const match = STORY_TEXT_BACKGROUND_COLORS.find(
      (item) => item.toLowerCase() === value,
    );
    if (!match) {
      throw new BadRequestException('Choose a story background color.');
    }
    return match;
  }

  /** Friends of this user, excluding the user. */
  private async friendIdsForStories(userId: string) {
    const ids = await this.friendsService.getFriendIds(userId);
    return [...new Set(ids.filter((id) => id !== userId))];
  }

  /** The viewer can always see their own stories, plus friends' stories. */
  private async storyVisibleAuthorIds(viewerId: string) {
    const friends = await this.friendIdsForStories(viewerId);
    return [viewerId, ...friends];
  }

  private async toStoryDto(story: StoryDocument, viewerId?: string) {
    const author = await this.usersService.findById(story.authorId.toString());
    const viewerHasViewed = viewerId
      ? story.authorId.toString() === viewerId ||
        story.viewers.some((v) => v.userId.toString() === viewerId)
      : false;
    const likedByMe = viewerId
      ? (story.likes || []).some((id) => id.toString() === viewerId)
      : false;

    return {
      id: story._id.toString(),
      authorId: story.authorId.toString(),
      author: author ? this.usersService.toPublicUser(author) : null,
      mediaUrl: story.mediaUrl || '',
      mediaType: story.mediaType,
      caption: story.caption || '',
      backgroundColor: story.backgroundColor || '',
      durationSeconds: story.durationSeconds,
      status: story.status,
      createdAt: story.createdAt,
      expiresAt: story.expiresAt,
      viewerCount: story.viewers.length,
      viewerHasViewed,
      likedByMe,
    };
  }
}
