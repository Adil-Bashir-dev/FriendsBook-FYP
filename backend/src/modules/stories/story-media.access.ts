import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { NextFunction, Request, Response } from 'express';
import { Model } from 'mongoose';
import { FriendsService } from '../friends/friends.service';
import { Story, StoryDocument } from './schemas/story.schema';

/**
 * Story files live in the shared /uploads folder. Post, chat, and reel files
 * stay public. A file that belongs to a story is served only to the author
 * and that author's friends.
 */
@Injectable()
export class StoryMediaAccess {
  private readonly logger = new Logger(StoryMediaAccess.name);

  constructor(
    @InjectModel(Story.name) private readonly storyModel: Model<StoryDocument>,
    private readonly jwtService: JwtService,
    private readonly friendsService: FriendsService,
  ) {}

  async allow(req: Request, res: Response, next: NextFunction) {
    const filename = this.filenameFrom(req);
    if (!filename) {
      next();
      return;
    }

    let story: { authorId?: { toString(): string } } | null = null;
    try {
      const escaped = filename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      story = await this.storyModel
        .findOne({ mediaUrl: { $regex: `/uploads/${escaped}$` } })
        .select('authorId')
        .lean();
    } catch (error) {
      this.logger.error(`Story media lookup failed for ${filename}`, error);
      next();
      return;
    }

    if (!story?.authorId) {
      next();
      return;
    }

    const userId = this.userIdFrom(req);
    if (!userId) {
      res.status(401).end();
      return;
    }

    const authorId = story.authorId.toString();
    if (authorId === userId) {
      next();
      return;
    }

    try {
      const friendIds = await this.friendsService.getFriendIds(authorId);
      if (friendIds.includes(userId)) {
        next();
        return;
      }
    } catch (error) {
      this.logger.error(`Story media friend check failed for ${filename}`, error);
      res.status(403).end();
      return;
    }

    res.status(403).end();
  }

  private filenameFrom(req: Request) {
    try {
      const pathOnly = (req.originalUrl || req.url || '').split('?')[0];
      const name = decodeURIComponent(
        pathOnly.replace(/^\/uploads\//, '').replace(/^\//, ''),
      );
      if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) {
        return '';
      }
      return name;
    } catch {
      return '';
    }
  }

  private userIdFrom(req: Request) {
    const header = req.headers?.authorization;
    const queryToken = req.query?.access_token;
    const token = header?.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : typeof queryToken === 'string'
        ? queryToken
        : '';
    if (!token) return '';
    try {
      const payload = this.jwtService.verify<{ sub?: string }>(token);
      return payload?.sub || '';
    } catch {
      return '';
    }
  }
}
