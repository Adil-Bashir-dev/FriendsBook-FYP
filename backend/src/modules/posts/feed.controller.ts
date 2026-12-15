import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecommendationService } from './recommendation.service';

@Controller('feed')
@UseGuards(JwtAuthGuard)
export class FeedController {
  constructor(private readonly recommendationService: RecommendationService) {}

  /** Pass the previous response's nextCursor to continue; omit it to start over. */
  @Get()
  getFeed(
    @Req() req: { user: { userId: string } },
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.recommendationService.getFeed(
      req.user.userId,
      limit ? parseInt(limit, 10) : undefined,
      typeof cursor === 'string' ? cursor : undefined,
    );
  }
}
