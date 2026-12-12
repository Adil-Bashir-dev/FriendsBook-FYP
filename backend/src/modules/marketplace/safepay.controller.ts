import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Logger,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ListingsService } from './listings.service';
import { SafepayService } from './safepay.service';

/**
 * Public SafePay callbacks. None of them trusts its own parameters: each one
 * asks SafePay's server for the tracker's real state before changing an order.
 */
@Controller('marketplace/payments/safepay')
export class SafepayController {
  private readonly logger = new Logger(SafepayController.name);

  constructor(
    private readonly listingsService: ListingsService,
    private readonly safepayService: SafepayService,
  ) {}

  /** SafePay sends the buyer here after the hosted checkout. */
  @Get('return')
  async returned(
    @Query('tracker') tracker: string | undefined,
    @Query('order') order: string | undefined,
    @Res() res: Response,
  ) {
    const outcome = await this.settle(tracker, 'return', order);
    res.redirect(
      this.safepayService.frontendResult(outcome.result, outcome.orderId),
    );
  }

  /** The buyer left the hosted checkout without paying. */
  @Get('cancel')
  async cancelled(
    @Query('tracker') tracker: string | undefined,
    @Query('order') order: string | undefined,
    @Res() res: Response,
  ) {
    const outcome = await this.settle(tracker, 'cancel', order);
    res.redirect(
      this.safepayService.frontendResult(outcome.result, outcome.orderId),
    );
  }

  /** Server-to-server notification, signed with the endpoint's shared secret. */
  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-sfpy-signature') signature: string | undefined,
  ) {
    if (!this.safepayService.verifyWebhook(req.rawBody, signature)) {
      throw new UnauthorizedException('Invalid SafePay signature.');
    }
    const event = (req.body || {}) as {
      type?: string;
      data?: { tracker?: string; metadata?: { order_id?: string } };
    };
    const tracker = String(event.data?.tracker || '');
    const type = String(event.type || '');
    if (
      !tracker ||
      (type !== 'payment.succeeded' && type !== 'payment.failed')
    ) {
      return { received: true, ignored: true };
    }
    // Not caught on purpose: if SafePay cannot be reached, a non-200 makes SafePay send the webhook again.
    const outcome = await this.listingsService.settleSafepay(
      tracker,
      type === 'payment.failed' ? 'webhook-failed' : 'webhook',
      String(event.data?.metadata?.order_id || ''),
    );
    return { received: true, result: outcome.result };
  }

  /** Redirect callbacks always land the buyer back on the Marketplace, even if verification fails. */
  private async settle(
    tracker: string | undefined,
    source: 'return' | 'cancel',
    order?: string,
  ) {
    const orderId = order && /^[a-f0-9]{24}$/i.test(order) ? order : '';
    if (!tracker) {
      // Without the tracker nothing is changed: an order id alone is not proof of who is calling.
      return {
        result:
          source === 'cancel' ? ('cancelled' as const) : ('pending' as const),
        orderId,
      };
    }
    try {
      return await this.listingsService.settleSafepay(tracker, source, orderId);
    } catch (error) {
      this.logger.warn(
        `SafePay ${source} could not be verified yet: ${String(error)}`,
      );
      return { result: 'pending' as const, orderId };
    }
  }
}
