import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MarketplaceService } from './marketplace.service';

@Controller('marketplace')
@UseGuards(JwtAuthGuard)
export class MarketplaceController {
  constructor(private readonly marketplaceService: MarketplaceService) {}

  @Get('ads/search')
  search(
    @Req() req: { user: { userId: string } },
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('location') location?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.marketplaceService.searchAds(req.user.userId, {
      q,
      category,
      location,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('trending')
  trending(@Req() req: { user: { userId: string } }) {
    return this.marketplaceService.getTrending(req.user.userId);
  }

  @Get('ads')
  browse(
    @Req() req: { user: { userId: string } },
    @Query('category') category?: string,
    @Query('location') location?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.marketplaceService.browseAds(req.user.userId, {
      category,
      location,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('ads/:externalId')
  detail(
    @Req() req: { user: { userId: string } },
    @Param('externalId') externalId: string,
  ) {
    return this.marketplaceService.getAdDetail(req.user.userId, externalId);
  }
}
