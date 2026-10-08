import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ListingsService } from './listings.service';

@Controller('marketplace/payments/jazzcash')
export class JazzCashController {
  constructor(private readonly listingsService: ListingsService) {}

  @Post('return')
  async returned(@Body() body: Record<string, string>, @Res() res: Response) {
    const url = await this.listingsService.handleJazzCashReturn(body || {});
    res.redirect(url);
  }

  @Get('return')
  async returnedGet(@Query() query: Record<string, string>, @Res() res: Response) {
    const url = await this.listingsService.handleJazzCashReturn(query || {});
    res.redirect(url);
  }
}
