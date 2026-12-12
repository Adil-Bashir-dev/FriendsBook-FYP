import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CheckoutDto } from './dto/checkout.dto';
import { ReviewOrderDto } from './dto/review-order.dto';
import { ListingsService } from './listings.service';
import { MarketplaceRateLimiter } from './marketplace-rate-limiter';
import { MarketplaceService } from './marketplace.service';

type AuthReq = { user: { userId: string } };

@Controller('marketplace')
@UseGuards(JwtAuthGuard)
export class MarketplaceController {
  constructor(
    private readonly marketplaceService: MarketplaceService,
    private readonly listingsService: ListingsService,
    private readonly rateLimiter: MarketplaceRateLimiter,
  ) {}

  @Get('ads/search')
  async search(
    @Req() req: AuthReq,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('location') location?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sort') sort?: string,
  ) {
    const parsedPage = page ? parseInt(page, 10) : undefined;
    const parsedLimit = limit ? parseInt(limit, 10) : undefined;
    const external = await this.marketplaceService.searchAds(req.user.userId, {
      q,
      category,
      location,
      page: 1,
      limit: 50,
    });
    if (!(q || '').trim()) return { ...external, ads: [] };
    const local = await this.localCatalog(req.user.userId, external, {
      q,
      category,
      location,
    });
    return this.listingsService.combine(local, this.cityScoped(external, location), {
      page: parsedPage,
      limit: parsedLimit,
      sort,
    });
  }

  @Get('trending')
  trending(@Req() req: AuthReq) {
    return this.marketplaceService.getTrending(req.user.userId);
  }

  @Get('ads')
  async browse(
    @Req() req: AuthReq,
    @Query('category') category?: string,
    @Query('location') location?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sort') sort?: string,
  ) {
    const external = await this.marketplaceService.browseAds(req.user.userId, {
      category,
      location,
      page: 1,
      limit: 50,
    });
    const local = await this.localCatalog(req.user.userId, external, {
      category,
      location,
    });
    return this.listingsService.combine(local, this.cityScoped(external, location), {
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
      sort,
    });
  }

  @Post('listings')
  @UseInterceptors(imageInterceptor())
  createListing(
    @Req() req: AuthReq,
    @Body() body: Record<string, string>,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    this.rateLimiter.assertAllowed(req.user.userId);
    return this.listingsService.create(req.user.userId, body, files || []);
  }

  @Get('listings/mine')
  myListings(@Req() req: AuthReq) {
    return this.listingsService.mine(req.user.userId);
  }

  @Patch('listings/:id')
  @UseInterceptors(imageInterceptor())
  updateListing(
    @Req() req: AuthReq,
    @Param('id') id: string,
    @Body() body: Record<string, string>,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    this.rateLimiter.assertAllowed(req.user.userId);
    return this.listingsService.update(req.user.userId, id, body, files || []);
  }

  @Delete('listings/:id')
  deleteListing(@Req() req: AuthReq, @Param('id') id: string) {
    return this.listingsService.remove(req.user.userId, id);
  }

  @Post('listings/:id/sold')
  markSold(@Req() req: AuthReq, @Param('id') id: string) {
    return this.listingsService.markSold(req.user.userId, id);
  }

  @Get('cart')
  cart(@Req() req: AuthReq) {
    return this.listingsService.cart(req.user.userId);
  }

  @Post('cart')
  addToCart(
    @Req() req: AuthReq,
    @Body() body: { listingId?: string; quantity?: number },
  ) {
    return this.listingsService.addToCart(
      req.user.userId,
      body.listingId || '',
      body.quantity,
    );
  }

  @Delete('cart/:listingId')
  removeFromCart(@Req() req: AuthReq, @Param('listingId') listingId: string) {
    return this.listingsService.removeFromCart(req.user.userId, listingId);
  }

  /** Creates a SafePay session for the buyer's own pending online order and returns the hosted checkout URL. */
  @Post('payments/safepay/:orderId/start')
  startSafepay(@Req() req: AuthReq, @Param('orderId') orderId: string) {
    this.rateLimiter.assertAllowed(req.user.userId);
    return this.listingsService.startSafepay(req.user.userId, orderId);
  }

  @Post('orders/checkout')
  checkout(@Req() req: AuthReq, @Body() body: CheckoutDto) {
    this.rateLimiter.assertAllowed(req.user.userId);
    return this.listingsService.checkout(
      req.user.userId,
      body.listingId,
      body.quantity,
      body,
    );
  }

  @Get('orders')
  myOrders(@Req() req: AuthReq) {
    return this.listingsService.myOrders(req.user.userId);
  }

  @Get('sales')
  mySales(@Req() req: AuthReq) {
    return this.listingsService.mySales(req.user.userId);
  }

  @Get('orders/:id')
  getOrder(@Req() req: AuthReq, @Param('id') id: string) {
    return this.listingsService.getOrder(req.user.userId, id);
  }

  @Patch('orders/:id')
  updateOrder(
    @Req() req: AuthReq,
    @Param('id') id: string,
    @Body() body: { status?: string },
  ) {
    return this.listingsService.updateStatus(req.user.userId, id, body.status || '');
  }

  @Post('orders/:id/review')
  review(
    @Req() req: AuthReq,
    @Param('id') id: string,
    @Body() body: ReviewOrderDto,
  ) {
    return this.listingsService.review(
      req.user.userId,
      id,
      body.rating,
      body.comment || '',
    );
  }

  @Get('ads/:externalId')
  async detail(@Req() req: AuthReq, @Param('externalId') externalId: string) {
    const local = await this.listingsService.getVisible(externalId, req.user.userId);
    if (local) return local;
    return this.marketplaceService.getAdDetail(req.user.userId, externalId);
  }

  private async localCatalog(
    userId: string,
    external: { personalization?: { location?: string; interests?: string[] }; widened?: boolean },
    query: { q?: string; category?: string; location?: string },
  ) {
    const explicit = (query.location || '').trim();
    const interests = explicit ? [] : external.personalization?.interests || [];
    const location = explicit || external.personalization?.location || '';
    const local = await this.listingsService.findPublic({
      category: query.category,
      location,
      q: query.q,
      interests,
    });
    if (!explicit && local.length === 0 && location && external.widened) {
      return this.listingsService.findPublic({
        category: query.category,
        location: '',
        q: query.q,
        interests,
      });
    }
    return local;
  }

  /** A chosen city stays exact. An empty picker keeps the existing personalized browse. */
  private cityScoped<T extends { ads?: Array<{ location?: string }>; widened?: boolean; message?: string }>(
    external: T,
    location?: string,
  ): T {
    const city = (location || '').trim().toLowerCase();
    if (!city) return external;
    const ads = (external.ads || []).filter(
      (ad) => String(ad.location || '').trim().toLowerCase() === city,
    );
    const message =
      typeof external.message === 'string' && /nearby|showing all available/i.test(external.message)
        ? undefined
        : external.message;
    return { ...external, ads, widened: false, message };
  }
}

function imageInterceptor() {
  return FilesInterceptor('images', 6, {
    storage: memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
  });
}
