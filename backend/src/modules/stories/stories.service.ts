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
  STORY_TTL_HOURS,
} from '../../common/constants/content.constants';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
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

  async createStory(authorId: string, file: Express.Multer.File | undefined) {
    if (!file) {
      throw new BadRequestException('A story image is required.');
    }

    const mime = file.mimetype || '';
    if (mime.startsWith('video/')) {
      throw new BadRequestException(
        'Video stories are not available in M6. Please upload a JPG or PNG image.',
      );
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

    const decision = await this.moderationService.evaluateForPublish({
      contentType: 'story',
      // originalname enables mock moderation markers in FYP demos/tests
      text: file.originalname || '',
      mediaUrls: [stored.url],
    });

    if (decision.outcome === 'REJECT') {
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

    const expiresAt = new Date(
      Date.now() + STORY_TTL_HOURS * 60 * 60 * 1000,
    );
    const status =
      decision.outcome === 'HOLD_PENDING'
        ? StoryStatus.PENDING_MODERATION
        : StoryStatus.PUBLISHED;

    const created = await this.storyModel.create({
      authorId: new Types.ObjectId(authorId),
      mediaUrl: stored.url,
      mediaType: StoryMediaType.IMAGE,
      viewers: [],
      expiresAt,
      status,
    });

    await this.moderationService.attachContentId(
      decision.queueId,
      created._id.toString(),
    );

    const dto = await this.toStoryDto(created, authorId);

    if (status === StoryStatus.PUBLISHED) {
      const audience =
        await this.friendsService.getContentAudienceIds(authorId);
      this.notificationsGateway.emitToUsers(audience, 'story:new', {
        story: dto,
        authorId,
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
   * Active published stories for D3=C audience, grouped into one ring per author (D1=C).
   */
  async listStoryRings(viewerId: string) {
    const authorIds = await this.friendsService.getFeedAuthorIds(viewerId);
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
    if (!already && story.authorId.toString() !== viewerId) {
      story.viewers.push({
        userId: new Types.ObjectId(viewerId),
        viewedAt: new Date(),
      });
      await story.save();
    }

    return {
      story: await this.toStoryDto(story, viewerId),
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

    return {
      storyId,
      viewers: story.viewers.map((v) => {
        const u = byId.get(v.userId.toString());
        return {
          userId: v.userId.toString(),
          viewedAt: v.viewedAt,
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

    const allowed = await this.friendsService.getFeedAuthorIds(viewerId);
    if (!allowed.includes(story.authorId.toString())) {
      throw new ForbiddenException('You cannot view this story.');
    }
    return story;
  }

  private async toStoryDto(story: StoryDocument, viewerId?: string) {
    const author = await this.usersService.findById(story.authorId.toString());
    const viewerHasViewed = viewerId
      ? story.authorId.toString() === viewerId ||
        story.viewers.some((v) => v.userId.toString() === viewerId)
      : false;

    return {
      id: story._id.toString(),
      authorId: story.authorId.toString(),
      author: author ? this.usersService.toPublicUser(author) : null,
      mediaUrl: story.mediaUrl,
      mediaType: story.mediaType,
      status: story.status,
      createdAt: story.createdAt,
      expiresAt: story.expiresAt,
      viewerCount: story.viewers.length,
      viewerHasViewed,
    };
  }
}
