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
  POST_VIDEO_MAX_BYTES,
  POST_VIDEO_MAX_DURATION_SECONDS,
  STORY_TEXT_BACKGROUND_COLORS,
} from '../../common/constants/content.constants';
import { CategoryStatus } from '../../common/constants/interest.constants';
import {
  REACTIONS,
  REACTION_TYPES,
  type ReactionType,
} from '../../common/constants/reaction.constants';
import { CategorizationService } from '../categorization/categorization.service';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { readMp4DurationSeconds } from '../stories/mp4-duration';
import { UsersService } from '../users/users.service';
import { Comment, CommentDocument } from './schemas/comment.schema';
import { PostShare, PostShareDocument } from './schemas/post-share.schema';
import {
  Post,
  PostDocument,
  PostMediaType,
  PostStatus,
} from './schemas/post.schema';

/** Every list a user can be in on a post. They can be in one at a time. */
const REACTION_FIELDS = ['likes', 'loves', 'smiles', 'dislikes'] as const;

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(PostShare.name)
    private readonly shareModel: Model<PostShareDocument>,
    @InjectModel(Comment.name)
    private readonly commentModel: Model<CommentDocument>,
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
    private readonly mediaService: MediaService,
    private readonly moderationService: ModerationService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly categorizationService: CategorizationService,
  ) {}

  async createPost(
    authorId: string,
    content: string,
    files: Express.Multer.File[],
    durationSeconds?: number,
    backgroundColor?: string,
  ) {
    const text = (content || '').trim();
    if (text.length > POST_TEXT_MAX_LENGTH) {
      throw new BadRequestException(
        `Post text cannot exceed ${POST_TEXT_MAX_LENGTH} characters.`,
      );
    }

    const incoming = files || [];
    const videoUploads = incoming.filter((file) =>
      (file.mimetype || '').toLowerCase().startsWith('video/'),
    );
    if (videoUploads.length > 0) {
      if (videoUploads.length > 1 || videoUploads.length !== incoming.length) {
        throw new BadRequestException(
          'A post may include one MP4 video or images, not both.',
        );
      }
      const file = videoUploads[0];
      const mime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
      if (mime !== 'video/mp4') {
        throw new BadRequestException('Post videos must be MP4.');
      }
      if (file.size > POST_VIDEO_MAX_BYTES) {
        throw new BadRequestException('Video cannot exceed 10 MB.');
      }
      const duration = readMp4DurationSeconds(file.buffer);
      if (duration == null) {
        throw new BadRequestException(
          'Could not read this video. Use an MP4 up to 30 seconds.',
        );
      }
      if (duration > POST_VIDEO_MAX_DURATION_SECONDS) {
        throw new BadRequestException(
          `Video cannot exceed ${POST_VIDEO_MAX_DURATION_SECONDS} seconds.`,
        );
      }
    }

    const media = await this.mediaService.saveUploads(incoming, {
      allowImages: true,
      allowVideo: true,
      videoMimeTypes: ['video/mp4'],
      videoMaxBytes: POST_VIDEO_MAX_BYTES,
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
    const mediaType =
      videos.length === 1
        ? PostMediaType.VIDEO
        : images.length > 0
          ? PostMediaType.IMAGE
          : PostMediaType.NONE;
    const textBackground =
      mediaType === PostMediaType.NONE
        ? this.resolveTextBackground(backgroundColor)
        : '';

    const mediaUrls = media.map((m) => m.url);
    // Images and video (through sampled frames) are moderated, not only the text.
    const decision = await this.moderationService.evaluateForPublish({
      contentType:
        mediaType === PostMediaType.VIDEO
          ? 'video'
          : mediaType === PostMediaType.IMAGE
            ? 'image'
            : 'post',
      text,
      mediaUrls,
      hasVideo: mediaType === PostMediaType.VIDEO,
      authorId,
    });

    if (decision.outcome === 'REJECT') {
      // Kept (hidden) for the moderation record; never shown anywhere.
      if (!decision.videoBlocked) {
        const rejected = await this.postModel.create({
          authorId: new Types.ObjectId(authorId),
          content: text,
          backgroundColor: textBackground,
          mediaUrls,
          mediaType,
          likes: [],
          dislikes: [],
          commentCount: 0,
          isDeleted: false,
          status: PostStatus.REJECTED,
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
      const pending = await this.postModel.create({
        authorId: new Types.ObjectId(authorId),
        content: text,
        backgroundColor: textBackground,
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
      backgroundColor: textBackground,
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

    // Topic detection runs in the background and never delays or blocks the upload.
    this.categorizationService.kick();

    const dto = await this.toPostDto(created, authorId);
    const audience = await this.friendsService.getContentAudienceIds(authorId);
    audience.push(authorId);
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
    const shares = await this.shareModel.find({ postId: post._id }).exec();
    await this.shareModel.deleteMany({ postId: post._id }).exec();
    const audience = new Set(
      await this.friendsService.getContentAudienceIds(userId),
    );
    audience.add(userId);
    for (const share of shares) {
      const sharerId = share.sharerId.toString();
      audience.add(sharerId);
      const watchers = await this.friendsService.getContentAudienceIds(sharerId);
      watchers.forEach((id) => audience.add(id));
    }
    this.notificationsGateway.emitToUsers([...audience], 'feed:post_deleted', {
      postId: post._id.toString(),
    });
    return { message: 'Post deleted.' };
  }

  /** Adds a reaction or switches to another one. Sending the same one again changes nothing. */
  async reactToPost(userId: string, postId: string, reaction: ReactionType) {
    const post = await this.getPublishedPostOrThrow(postId);
    await this.assertCanViewPost(userId, post);
    if (post.authorId.toString() === userId) {
      throw new BadRequestException('You cannot react to your own post.');
    }
    const { field, notice, done } = REACTIONS[reaction];
    const updated = await this.changeReaction(post._id, userId, field);
    if (!updated) {
      const current = await this.getPublishedPostOrThrow(postId);
      return { message: done, post: await this.toPostDto(current, userId) };
    }
    await this.notifyPostOwner(updated, userId, NotificationType.LIKE, notice, {
      reaction,
    });
    const dto = await this.toPostDto(updated, userId);
    await this.emitReactionUpdate(updated, dto, { reactedBy: userId, reaction });
    return { message: done, post: dto };
  }

  /** Takes the reaction back. Without one, nothing changes. */
  async removeReaction(userId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    await this.assertCanViewPost(userId, post);
    const updated = await this.changeReaction(post._id, userId, null);
    const current = updated ?? (await this.getPublishedPostOrThrow(postId));
    const dto = await this.toPostDto(current, userId);
    if (updated) await this.emitReactionUpdate(updated, dto);
    return { message: 'Reaction removed.', post: dto };
  }

  async dislikePost(userId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    await this.assertCanViewPost(userId, post);
    const disliked = post.dislikes.some((id) => id.toString() === userId);
    const updated = await this.changeReaction(
      post._id,
      userId,
      disliked ? null : 'dislikes',
    );
    const current = updated ?? (await this.getPublishedPostOrThrow(postId));
    if (updated && !disliked) {
      await this.notifyPostOwner(
        updated,
        userId,
        NotificationType.DISLIKE,
        'disliked your post.',
      );
    }

    const dto = await this.toPostDto(current, userId);
    if (updated) await this.emitReactionUpdate(updated, dto);
    return {
      message: disliked ? 'Dislike removed.' : 'Post disliked.',
      post: dto,
    };
  }

  /**
   * Moves the user into one list and out of the others in a single atomic step, so concurrent
   * or repeated requests cannot leave two reactions. Returns null when nothing had to change.
   */
  private changeReaction(
    postId: Types.ObjectId,
    userId: string,
    field: (typeof REACTION_FIELDS)[number] | null,
  ): Promise<PostDocument | null> {
    const uid = new Types.ObjectId(userId);
    const others = REACTION_FIELDS.filter((item) => item !== field);
    return this.postModel
      .findOneAndUpdate(
        field
          ? { _id: postId, [field]: { $ne: uid } }
          : { _id: postId, $or: others.map((item) => ({ [item]: uid })) },
        {
          $pull: Object.fromEntries(others.map((item) => [item, uid])),
          ...(field ? { $addToSet: { [field]: uid } } : {}),
          $inc: { reactionVersion: 1 },
        },
        { returnDocument: 'after' },
      )
      .exec();
  }

  async listComments(viewerId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    await this.assertCanViewPost(viewerId, post);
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
    await this.assertCanViewPost(userId, post);
    if (post.authorId.toString() === userId) {
      throw new BadRequestException('You cannot comment on your own post.');
    }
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

    const recent = await this.commentModel
      .findOne({
        postId: post._id,
        authorId: new Types.ObjectId(userId),
        content: text,
        createdAt: { $gte: new Date(Date.now() - 5000) },
      })
      .exec();
    if (recent) {
      const author = await this.usersService.findById(userId);
      return {
        message: 'Comment published.',
        duplicate: true,
        comment: {
          id: recent._id.toString(),
          postId,
          authorId: userId,
          author: author ? this.usersService.toPublicUser(author) : null,
          content: recent.content,
          createdAt: recent.createdAt,
          updatedAt: recent.updatedAt,
        },
        post: await this.toPostDto(post, userId),
      };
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
      'commented on your post.',
      { contextId: created._id.toString() },
    );

    const author = await this.usersService.findById(userId);
    const comment = {
      id: created._id.toString(),
      postId,
      authorId: userId,
      author: author ? this.usersService.toPublicUser(author) : null,
      content: created.content,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
    const audience = await this.friendsService.getContentAudienceIds(
      post.authorId.toString(),
    );
    audience.push(post.authorId.toString());
    this.notificationsGateway.emitToUsers(audience, 'feed:comment', {
      postId,
      comment,
      commentCount: post.commentCount,
    });
    return {
      message: 'Comment published.',
      moderation: {
        outcome: decision.outcome,
        verdict: decision.verdict,
        reason: decision.reason,
        queueId: decision.queueId,
      },
      comment,
      post: await this.toPostDto(post, userId),
    };
  }

  async sharePost(userId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    if (post.authorId.toString() === userId) {
      throw new BadRequestException('You cannot share your own post.');
    }
    await this.friendsService.assertCanViewProfile(
      userId,
      post.authorId.toString(),
      'You cannot share this post.',
    );

    let share;
    try {
      share = await this.shareModel.create({
        sharerId: new Types.ObjectId(userId),
        postId: post._id,
      });
    } catch {
      const existing = await this.shareModel
        .findOne({
          sharerId: new Types.ObjectId(userId),
          postId: post._id,
        })
        .exec();
      if (!existing) {
        throw new BadRequestException('Unable to share this post.');
      }
      return {
        message: 'Post shared.',
        duplicate: true,
        share: await this.toShareDto(existing, userId),
      };
    }

    await this.notifyPostOwner(post, userId, NotificationType.SHARE, 'shared your post.');
    const shareDto = await this.toShareDto(share, userId);
    // Sharing never widens who may see a private profile's post.
    const audience = await this.friendsService.filterViewers(
      post.authorId.toString(),
      [...(await this.friendsService.getContentAudienceIds(userId)), userId],
    );
    this.notificationsGateway.emitToUsers(audience, 'feed:new_post', {
      itemType: 'share',
      share: shareDto,
    });
    return { message: 'Post shared.', share: shareDto };
  }

  async listAuthorPosts(viewerId: string, authorId: string) {
    await this.friendsService.assertCanViewProfile(
      viewerId,
      authorId,
      'You cannot view these posts.',
    );
    const posts = await this.postModel
      .find({
        authorId: new Types.ObjectId(authorId),
        isDeleted: false,
        status: PostStatus.PUBLISHED,
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .exec();
    return {
      posts: await Promise.all(posts.map((post) => this.toPostDto(post, viewerId))),
    };
  }

  async getPost(viewerId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    await this.assertCanViewPost(viewerId, post);
    return { post: await this.toPostDto(post, viewerId) };
  }

  async listLikers(viewerId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    await this.assertCanViewPost(viewerId, post);
    const reactionOf = new Map<string, ReactionType>();
    for (const type of REACTION_TYPES) {
      for (const id of post[REACTIONS[type].field] ?? []) {
        reactionOf.set(id.toString(), type);
      }
    }
    const users = await this.usersService.findByIds([...reactionOf.keys()]);
    return {
      users: users.map((user) => ({
        ...this.usersService.toPublicUser(user),
        reaction: reactionOf.get(user._id.toString()),
      })),
    };
  }

  async listSharers(viewerId: string, postId: string) {
    const post = await this.getPublishedPostOrThrow(postId);
    await this.assertCanViewPost(viewerId, post);
    const shares = await this.shareModel
      .find({ postId: post._id })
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

  private async assertCanViewPost(viewerId: string, post: PostDocument) {
    await this.friendsService.assertCanViewProfile(
      viewerId,
      post.authorId.toString(),
      'You cannot view this post.',
    );
  }

  /** The most recent share of each post made by one of these users. */
  async latestSharesByPost(postIds: Types.ObjectId[], sharerIds: string[]) {
    const latest = new Map<string, PostShareDocument>();
    if (!postIds.length || !sharerIds.length) return latest;
    const shares = await this.shareModel
      .find({
        postId: { $in: postIds },
        sharerId: { $in: sharerIds.map((id) => new Types.ObjectId(id)) },
      })
      .sort({ createdAt: 1 })
      .exec();
    shares.forEach((share) => latest.set(share.postId.toString(), share));
    return latest;
  }

  private async notifyPostOwner(
    post: PostDocument,
    actorId: string,
    type: NotificationType,
    text: string,
    extra: { contextId?: string; reaction?: ReactionType } = {},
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
      ...extra,
      message: `${name} ${text}`,
    });
  }

  async toShareDto(
    share: PostShareDocument,
    viewerId?: string,
    original?: PostDocument | null,
  ) {
    const post = original ?? (await this.postModel.findById(share.postId).exec());
    const sharer = await this.usersService.findById(share.sharerId.toString());
    return {
      id: share._id.toString(),
      sharerId: share.sharerId.toString(),
      sharer: sharer ? this.usersService.toPublicUser(sharer) : null,
      postId: share.postId.toString(),
      post: post ? await this.toPostDto(post, viewerId) : null,
      createdAt: share.createdAt,
    };
  }

  /** `added` is set only for a new or changed reaction, so the owner's screen can celebrate it. */
  private async emitReactionUpdate(
    post: PostDocument,
    dto: Awaited<ReturnType<PostsService['toPostDto']>>,
    added?: { reactedBy: string; reaction: ReactionType },
  ) {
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
      loves: dto.loves,
      smiles: dto.smiles,
      dislikes: dto.dislikes,
      reactionCount: dto.reactionCount,
      reactionVersion: dto.reactionVersion,
      authorId: post.authorId.toString(),
      ...added,
    });
  }

  private resolveTextBackground(color?: string) {
    const value = (color || '').trim().toLowerCase();
    if (!value) return '';
    const match = STORY_TEXT_BACKGROUND_COLORS.find(
      (item) => item.toLowerCase() === value,
    );
    if (!match) {
      throw new BadRequestException('Choose a text background color.');
    }
    return match;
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

  /** Shown under the post in the feed. Only looked up when there is something to show. */
  private async latestComment(post: PostDocument) {
    if (!post.commentCount) return null;
    const comment = await this.commentModel
      .findOne({ postId: post._id, isDeleted: false })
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

  async toPostDto(post: PostDocument, viewerId?: string) {
    const author = await this.usersService.findById(post.authorId.toString());
    const likes = post.likes.map((id) => id.toString());
    const loves = (post.loves ?? []).map((id) => id.toString());
    const smiles = (post.smiles ?? []).map((id) => id.toString());
    const dislikes = post.dislikes.map((id) => id.toString());
    const lists = { like: likes, love: loves, smile: smiles, dislike: dislikes };
    const shareCount = await this.shareModel.countDocuments({ postId: post._id }).exec();
    const viewerHasShared = viewerId
      ? Boolean(
          await this.shareModel
            .exists({
              postId: post._id,
              sharerId: new Types.ObjectId(viewerId),
            })
            .exec(),
        )
      : false;
    return {
      id: post._id.toString(),
      authorId: post.authorId.toString(),
      author: author ? this.usersService.toPublicUser(author) : null,
      content: post.content,
      backgroundColor: post.backgroundColor || '',
      mediaUrls: post.mediaUrls,
      mediaType: post.mediaType,
      likes,
      loves,
      smiles,
      dislikes,
      reactionCount: likes.length + loves.length + smiles.length,
      reactionVersion: post.reactionVersion ?? 0,
      likeCount: likes.length,
      dislikeCount: dislikes.length,
      commentCount: post.commentCount,
      latestComment: await this.latestComment(post),
      shareCount,
      viewerHasShared,
      status: post.status,
      category: post.category ?? null,
      categoryStatus: post.categoryStatus ?? CategoryStatus.PENDING,
      isDeleted: post.isDeleted,
      viewerReaction: viewerId
        ? ((Object.keys(lists) as (keyof typeof lists)[]).find((type) =>
            lists[type].includes(viewerId),
          ) ?? null)
        : null,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
    };
  }
}
