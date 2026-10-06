import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ReelsService } from '../reels/reels.service';
import { PostsService } from './posts.service';

@Controller('feed')
@UseGuards(JwtAuthGuard)
export class FeedController {
  constructor(
    private readonly postsService: PostsService,
    private readonly reelsService: ReelsService,
  ) {}

  @Get()
  async getFeed(
    @Req() req: { user: { userId: string } },
    @Query('limit') limit?: string,
    @Query('skip') skip?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const parsedSkip = skip ? parseInt(skip, 10) : 0;

    const [postsResult, reelsResult] = await Promise.all([
      this.postsService.getFeed(req.user.userId, parsedLimit, parsedSkip),
      this.reelsService.getFeedReels(req.user.userId, parsedLimit, parsedSkip),
    ]);

    const items = [
      ...postsResult.posts.map((post) => ({
        itemType: 'post' as const,
        createdAt: post.createdAt,
        post,
      })),
      ...reelsResult.reels.map((reel) => ({
        itemType: 'reel' as const,
        createdAt: reel.createdAt,
        reel,
      })),
      ...(postsResult.shares ?? []).map((share) => ({
        itemType: 'share' as const,
        createdAt: share.createdAt,
        share,
      })),
    ].sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });

    return {
      items: items.slice(0, Number.isFinite(parsedLimit) ? parsedLimit : 20),
      posts: postsResult.posts,
      reels: reelsResult.reels,
    };
  }
}
