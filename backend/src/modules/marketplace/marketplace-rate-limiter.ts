import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { MARKETPLACE_MAX_REQUESTS_PER_MINUTE } from '../../common/constants/marketplace.constants';

type WindowEntry = { count: number; resetAt: number };

/** D10=A: simple in-memory per-user throttle for marketplace provider calls. */
@Injectable()
export class MarketplaceRateLimiter {
  private readonly windows = new Map<string, WindowEntry>();

  assertAllowed(userId: string) {
    const now = Date.now();
    const existing = this.windows.get(userId);
    if (!existing || existing.resetAt <= now) {
      this.windows.set(userId, { count: 1, resetAt: now + 60_000 });
      return;
    }
    if (existing.count >= MARKETPLACE_MAX_REQUESTS_PER_MINUTE) {
      throw new HttpException(
        'Marketplace rate limit exceeded. Try again in a minute.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    existing.count += 1;
  }
}
