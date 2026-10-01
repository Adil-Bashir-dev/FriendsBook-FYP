import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  POST_MAX_IMAGES,
  POST_TEXT_MAX_LENGTH,
  VIDEO_MAX_DURATION_SECONDS,
} from '../../common/constants/content.constants';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { UsersService } from '../users/users.service';
import { Comment, CommentDocument } from './schemas/comment.schema';
import {
  Post,
  PostDocument,
  PostMediaType,
  PostStatus,
} from './schemas/post.schema';
import { Report, ReportDocument } from './schemas/report.schema';

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Comment.name)
    private readonly commentModel: Model<CommentDocument>,
    @InjectModel(Report.name)
    private readonly reportModel: Model<ReportDocument>,
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
    private readonly mediaService: MediaService,
    private readonly moderationService: ModerationService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  async createPost(
    authorId: string,
    content: string,
    files: Express.Multer.File[],
    durationSeconds?: number,
  ) {
    const text = (content || '').trim();
    if (text.length > POST_TEXT_MAX_LENGTH) {
      throw new BadRequestException(
        `Post text cannot exceed ${POST_TEXT_MAX_LENGTH} characters.`,
      );
    }

    const incoming = files || [];
    // D4=C: block video posts before upload/persist (no unmoderated video)
    const hasVideoUpload = incoming.some((f) =>
      (f.mimetype || '').startsWith('video/'),
    );
    if (hasVideoUpload) {
      const preflight = await this.moderationService.evaluateForPublish({
        contentType: 'video',
        text,
        hasVideo: true,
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
    }

    const media = await this.mediaService.saveUploads(incoming, {
      allowImages: true,
      allowVideo: true,
    });

    const images = media.filter((m) => m.kind === 'image');
    const videos = media.filter((m) => m.kind === 'video');

    if (!text && media.length === 0) {
      throw new BadRequestException('Post cannot be empty.');
    }
    if (images.length > 0 && videos.length > 0) {
      throw new BadRequestException(
        'A post may include up to 10 images OR 1 video, not both.',
      );
    }
    if (images.length > POST_MAX_IMAGES) {
      throw new BadRequestException(
        `A post may include at most ${POST_MAX_IMAGES} images.`,
      );
    }
    if (videos.length > 1) {
      throw new BadRequestException('A post may include at most 1 video.');
    }
    if (
      videos.length === 1 &&
      durationSeconds !== undefined &&
      durationSeconds > VIDEO_MAX_DURATION_SECONDS
    ) {
      throw new BadRequestException(
        `Video cannot exceed ${VIDEO_MAX_DURATION_SECONDS} seconds.`,
      );
    }

    const mediaType =
      videos.length === 1
        ? PostMediaType.VIDEO
        : images.length > 0
          ? PostMediaType.IMAGE
          : PostMediaType.NONE;

    const mediaUrls = media.map((m) => m.url);
    const decision = await this.moderationService.evaluateForPublish({
      contentType:
        mediaType === PostMediaType.IMAGE
          ? 'image'
          : mediaType === PostMediaType.VIDEO
            ? 'video'
            : 'post',
      text,
      mediaUrls,
      hasVideo: mediaType === PostMediaType.VIDEO,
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

    if (decision.outcome === 'HOLD_PENDING') {
      const pending = await this.postModel.create({
        authorId: new Types.ObjectId(authorId),
        content: text,
        mediaUrls,
        mediaType,
        likes: [],
        dislikes: [],
        commentCount: 0,
        isDeleted: false,
        status: PostStatus.PENDING_MODERATION,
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
        post: await this.toPostDto(pending, authorId),
      };
    }

    const created = await this.postModel.create({
      authorId: new Types.ObjectId(authorId),
      content: text,
      mediaUrls,
      mediaType,
      likes: [],
      dislikes: [],
      commentCount: 0,
      isDeleted: false,
      status: PostStatus.PUBLISHED,
    });
    await this.moderationService.attachContentId(
      decision.queueId,
      created._id.toString(),
    );

    const dto = await this.toPostDto(created, authorId);
    const audience = await this.friendsService.getContentAudienceIds(authorId);
    this.notificationsGateway.emitToUsers(audience, 'feed:new_post', {
      itemType: 'post',
      post: dto,
    });

    return {
      message: 'Post published successfully',
      moderation: {
        outcome: decision.outcome,
        verdict: decision.verdict,
        reason: decision.reason,
        queueId: decision.queueId,
      },
      post: dto,
    };
  }

  async softDeletePost(userId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId, {
      includeDeleted: true,
    });
    if (post.authorId.toString() !== userId) {
      throw new ForbiddenException('You can only delete your own posts.');
    }
    if (post.isDeleted) {
      return { message: 'Post already deleted.' };
    }
    post.isDeleted = true;
    await post.save();
    return { message: 'Post deleted.' };
  }

  async likePost(userId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    const uid = new Types.ObjectId(userId);
    const liked = post.likes.some((id) => id.equals(uid));
    post.dislikes = post.dislikes.filter((id) => !id.equals(uid));
    if (liked) {
      post.likes = post.likes.filter((id) => !id.equals(uid));
    } else {
      post.likes.push(uid);
    }
    await post.save();

    if (!liked) {
      await this.notifyPostOwner(post, userId, NotificationType.LIKE, 'liked');
    }

    const dto = await this.toPostDto(post, userId);
    await this.emitReactionUpdate(post, dto);
    return { message: liked ? 'Like removed.' : 'Post liked.', post: dto };
  }

  async dislikePost(userId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    const uid = new Types.ObjectId(userId);
    const disliked = post.dislikes.some((id) => id.equals(uid));
    post.likes = post.likes.filter((id) => !id.equals(uid));
    if (disliked) {
      post.dislikes = post.dislikes.filter((id) => !id.equals(uid));
    } else {
      post.dislikes.push(uid);
    }
    await post.save();

    if (!disliked) {
      await this.notifyPostOwner(
        post,
        userId,
        NotificationType.DISLIKE,
        'disliked',
      );
    }

    const dto = await this.toPostDto(post, userId);
    await this.emitReactionUpdate(post, dto);
    return {
      message: disliked ? 'Dislike removed.' : 'Post disliked.',
      post: dto,
    };
  }

  async listComments(postId: string) {
    await this.getPublishedPostOrThrow(postId);
    const comments = await this.commentModel
      .find({
        postId: new Types.ObjectId(postId),
        isDeleted: false,
      })
      .sort({ createdAt: 1 })
      .exec();

    const authors = await this.usersService.findByIds(
      comments.map((c) => c.authorId.toString()),
    );
    const map = new Map(authors.map((u) => [u._id.toString(), u]));

    return {
      comments: comments.map((c) => ({
        id: c._id.toString(),
        postId: c.postId.toString(),
        authorId: c.authorId.toString(),
        author: map.has(c.authorId.toString())
          ? this.usersService.toPublicUser(map.get(c.authorId.toString())!)
          : null,
        content: c.content,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      })),
    };
  }

  async addComment(userId: string, postId: string, content: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    const text = content.trim();
    if (!text) {
      throw new BadRequestException('Comment cannot be empty.');
    }

    const decision = await this.moderationService.evaluateForPublish({
      contentType: 'comment',
      text,
    });

    // D8=A: no comment status — only insert when SAFE/PUBLISH.
    // D2=A: unavailable → do not insert (fail closed without pending comment).
    if (decision.outcome !== 'PUBLISH') {
      throw new BadRequestException({
        message:
          decision.outcome === 'HOLD_PENDING'
            ? 'Comment moderation is temporarily unavailable. Please try again shortly.'
            : decision.message,
        moderation: {
          outcome: decision.outcome,
          verdict: decision.verdict,
          reason: decision.reason,
          queueId: decision.queueId,
        },
      });
    }

    const created = await this.commentModel.create({
      postId: post._id,
      authorId: new Types.ObjectId(userId),
      content: text,
      isDeleted: false,
    });
    await this.moderationService.attachContentId(
      decision.queueId,
      created._id.toString(),
    );

    post.commentCount += 1;
    await post.save();

    await this.notifyPostOwner(
      post,
      userId,
      NotificationType.COMMENT,
      'commented on',
    );

    const author = await this.usersService.findById(userId);
    return {
      message: 'Comment published.',
      moderation: {
        outcome: decision.outcome,
        verdict: decision.verdict,
        reason: decision.reason,
        queueId: decision.queueId,
      },
      comment: {
        id: created._id.toString(),
        postId: postId,
        authorId: userId,
        author: author ? this.usersService.toPublicUser(author) : null,
        content: created.content,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      },
      post: await this.toPostDto(post, userId),
    };
  }

  async reportPost(userId: string, postId: string, reason: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    if (post.authorId.toString() === userId) {
      throw new BadRequestException('You cannot report your own post.');
    }

    await this.reportModel.create({
      postId: post._id,
      reporterId: new Types.ObjectId(userId),
      reason: reason.trim(),
      status: 'RECORDED',
    });

    const { decision, hidden } = await this.moderationService.rescanReportedPost(
      {
        postId,
        text: post.content,
        mediaUrls: post.mediaUrls,
        mediaType: post.mediaType,
        reporterReason: reason.trim(),
      },
    );

    return {
      message: hidden
        ? 'Thank you, your report has been submitted. The post was removed after AI re-scan.'
        : 'Thank you, your report has been submitted.',
      moderation: {
        outcome: decision.outcome,
        verdict: decision.verdict,
        reason: decision.reason,
        queueId: decision.queueId,
        hidden,
      },
    };
  }

  async getFeed(viewerId: string, limit = 20, skip = 0) {
    const authorIds = await this.friendsService.getFeedAuthorIds(viewerId);
    const objectIds = authorIds.map((id) => new Types.ObjectId(id));
    const safeLimit = Math.min(Math.max(limit, 1), 50);
    const safeSkip = Math.max(skip, 0);

    const posts = await this.postModel
      .find({
        authorId: { $in: objectIds },
        isDeleted: false,
        status: PostStatus.PUBLISHED,
      })
      .sort({ createdAt: -1 })
      .skip(safeSkip)
      .limit(safeLimit)
      .exec();

    return {
      posts: await Promise.all(posts.map((p) => this.toPostDto(p, viewerId))),
      limit: safeLimit,
      skip: safeSkip,
    };
  }

  private async notifyPostOwner(
    post: PostDocument,
    actorId: string,
    type: NotificationType,
    verb: string,
  ) {
    const ownerId = post.authorId.toString();
    if (ownerId === actorId) return;

    const actor = await this.usersService.findById(actorId);
    const name = actor?.fullName || 'Someone';
    await this.notificationsService.createNotification({
      recipientId: ownerId,
      actorId,
      type,
      referenceId: post._id.toString(),
      message: `${name} ${verb} your post.`,
    });
  }

  private async emitReactionUpdate(post: PostDocument, dto: Awaited<ReturnType<PostsService['toPostDto']>>) {
    const audience = await this.friendsService.getContentAudienceIds(
      post.authorId.toString(),
    );
    audience.push(post.authorId.toString());
    this.notificationsGateway.emitToUsers(audience, 'reaction:update', {
      itemType: 'post',
      postId: post._id.toString(),
      likeCount: dto.likeCount,
      dislikeCount: dto.dislikeCount,
      commentCount: dto.commentCount,
      likes: dto.likes,
      dislikes: dto.dislikes,
    });
  }

  private async getPublishedPostOrThrow(
    postId: string,
    opts?: { includeDeleted?: boolean },
  ) {
    if (!Types.ObjectId.isValid(postId)) {
      throw new BadRequestException('Invalid post id.');
    }
    const post = await this.postModel.findById(postId).exec();
    if (!post || post.status !== PostStatus.PUBLISHED) {
      throw new NotFoundException('Post not found.');
    }
    if (!opts?.includeDeleted && post.isDeleted) {
      throw new NotFoundException('Post not found.');
    }
    return post;
  }

  private async toPostDto(post: PostDocument, viewerId?: string) {
    const author = await this.usersService.findById(post.authorId.toString());
    const likes = post.likes.map((id) => id.toString());
    const dislikes = post.dislikes.map((id) => id.toString());
    return {
      id: post._id.toString(),
      authorId: post.authorId.toString(),
      author: author ? this.usersService.toPublicUser(author) : null,
      content: post.content,
      mediaUrls: post.mediaUrls,
      mediaType: post.mediaType,
      likes,
      dislikes,
      likeCount: likes.length,
      dislikeCount: dislikes.length,
      commentCount: post.commentCount,
      status: post.status,
      isDeleted: post.isDeleted,
      viewerReaction: viewerId
        ? likes.includes(viewerId)
          ? 'like'
          : dislikes.includes(viewerId)
            ? 'dislike'
            : null
        : null,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
    };
  }
}
