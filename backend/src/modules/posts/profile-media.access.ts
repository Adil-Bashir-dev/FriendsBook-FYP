import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { NextFunction, Request, Response } from 'express';
import { Model } from 'mongoose';
import { isPublicProfile } from '../../common/constants/interest.constants';
import { FriendsService } from '../friends/friends.service';
import { Post, PostDocument } from './schemas/post.schema';
import { Reel, ReelDocument } from '../reels/schemas/reel.schema';
import { UsersService } from '../users/users.service';

const MAX_REMEMBERED = 5000;
const NO_OWNER_TTL_MS = 60 * 1000;

/**
 * Post and reel files of a private profile are served only to people who may see that profile.
 * Files of public profiles, avatars, chat and marketplace media are served as before.
 */
@Injectable()
export class ProfileMediaAccess {
  private readonly logger = new Logger(ProfileMediaAccess.name);
  /** file name -> author. Names are random and never reused, so only "no owner" can go stale. */
  private readonly owners = new Map<
    string,
    { ownerId: string | null; at: number }
  >();

  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Reel.name) private readonly reelModel: Model<ReelDocument>,
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
  ) {}

  async allow(req: Request, res: Response, next: NextFunction) {
    const filename = this.filenameFrom(req);
    if (!filename) {
      res.status(404).end();
      return;
    }
    try {
      const ownerId = await this.ownerOf(filename);
      if (!ownerId) {
        next();
        return;
      }
      const owner = await this.usersService.findById(ownerId);
      if (owner?.isActive && isPublicProfile(owner)) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store');
      const viewerId = this.viewerFrom(req);
      if (!viewerId) {
        res.status(401).end();
        return;
      }
      if (!(await this.friendsService.canViewProfile(viewerId, ownerId))) {
        res.status(403).end();
        return;
      }
      next();
    } catch (error) {
      this.logger.error(`Media access check failed for ${filename}`, error);
      res.status(503).end();
    }
  }

  /** Uploads are flat files; any other spelling of a path could slip past the lookup. */
  private filenameFrom(req: Request) {
    try {
      const path = (req.originalUrl || '').split('?')[0];
      if (!path.startsWith('/uploads/')) return '';
      const name = decodeURIComponent(path.slice('/uploads/'.length));
      return /[/\\:\0]/.test(name) || /[. ]$/.test(name) ? '' : name;
    } catch {
      return '';
    }
  }

  private async ownerOf(filename: string): Promise<string | null> {
    // The file system may ignore case, so the lookup must too.
    const key = filename.toLowerCase();
    const known = this.owners.get(key);
    if (known && (known.ownerId || Date.now() - known.at < NO_OWNER_TTL_MS)) {
      return known.ownerId;
    }
    const escaped = filename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const url = new RegExp(`/uploads/${escaped}$`, 'i');
    const [post, reel] = await Promise.all([
      this.postModel.findOne({ mediaUrls: url }).select('authorId').lean(),
      this.reelModel.findOne({ videoUrl: url }).select('authorId').lean(),
    ]);
    const ownerId = (post ?? reel)?.authorId?.toString() ?? null;
    if (this.owners.size >= MAX_REMEMBERED) this.owners.clear();
    this.owners.set(key, { ownerId, at: Date.now() });
    return ownerId;
  }

  private viewerFrom(req: Request) {
    const header = req.headers?.authorization;
    const queryToken = req.query?.access_token;
    const token = header?.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : typeof queryToken === 'string'
        ? queryToken
        : '';
    if (!token) return '';
    try {
      return this.jwtService.verify<{ sub?: string }>(token).sub ?? '';
    } catch {
      return '';
    }
  }
}
