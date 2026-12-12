import { createHmac, timingSafeEqual } from 'crypto';
import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** SafePay marks a paid tracker with this state. Every other state is "not paid". */
export const SAFEPAY_PAID_STATE = 'TRACKER_ENDED';

export type SafepayPayment = {
  tracker: string;
  state: string;
  /** Lowest denomination (paisa for PKR). Null when SafePay did not report it. */
  amount: number | null;
  currency: string | null;
};

type Settings = {
  apiKey: string;
  secretKey: string;
  webhookSecret: string;
  environment: string;
  apiBase: string;
  returnUrl: string;
  cancelUrl: string;
};

/**
 * SafePay Express Checkout (v3) client.
 * Flow: create tracker -> passport token -> hosted /embedded/ page ->
 * verify by fetching the tracker or by a signed webhook. The redirect back is
 * never trusted on its own.
 */
@Injectable()
export class SafepayService {
  private readonly logger = new Logger(SafepayService.name);

  constructor(private readonly config: ConfigService) {}

  isConfigured() {
    const settings = this.settings();
    return Boolean(settings.apiKey && settings.secretKey);
  }

  assertConfigured() {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException('SafePay is not configured.');
    }
    return this.settings();
  }

  /** PKR to the lowest denomination SafePay expects (paisa). */
  toMinorUnits(totalPkr: number) {
    const minor = Math.round(Number(totalPkr) * 100);
    if (!Number.isInteger(minor) || minor < 100) {
      throw new ServiceUnavailableException(
        'This order amount cannot be paid online.',
      );
    }
    return minor;
  }

  /** Creates a payment session and returns the hosted checkout URL for it. */
  async startCheckout(input: { orderId: string; totalPkr: number }) {
    const settings = this.assertConfigured();
    const amount = this.toMinorUnits(input.totalPkr);
    const created = await this.call<{ tracker?: { token?: string } }>(
      'POST',
      '/order/payments/v3/',
      {
        merchant_api_key: settings.apiKey,
        intent: 'CYBERSOURCE',
        mode: 'payment',
        currency: 'PKR',
        amount,
        include_fees: false,
        metadata: { order_id: input.orderId },
      },
    );
    const tracker = created?.tracker?.token;
    if (!tracker) {
      throw new BadGatewayException(
        'SafePay did not return a payment session.',
      );
    }
    const tbt = await this.call<string>('POST', '/client/passport/v1/token');
    if (typeof tbt !== 'string' || !tbt) {
      throw new BadGatewayException('SafePay did not return a checkout token.');
    }
    return {
      tracker,
      amount,
      url: this.checkoutUrl({
        tbt,
        tracker,
        orderId: input.orderId,
        // The tracker is unguessable, so only the buyer's own attempt can change the order from these links.
        redirectUrl: withParams(settings.returnUrl, input.orderId, tracker),
        cancelUrl: withParams(settings.cancelUrl, input.orderId, tracker),
      }),
    };
  }

  checkoutUrl(input: {
    tbt: string;
    tracker: string;
    orderId: string;
    redirectUrl: string;
    cancelUrl: string;
  }) {
    const settings = this.settings();
    const params = new URLSearchParams({
      tbt: input.tbt,
      tracker: input.tracker,
      environment: settings.environment,
      source: 'hosted',
      redirect_url: input.redirectUrl,
      cancel_url: input.cancelUrl,
      order_id: input.orderId,
    });
    return `${settings.apiBase.replace(/\/$/, '')}/embedded/?${params.toString()}`;
  }

  /** Server-side source of truth for a tracker's state and amount. */
  async fetchPayment(tracker: string): Promise<SafepayPayment> {
    this.assertConfigured();
    const data = await this.call<{
      tracker?: {
        token?: string;
        state?: string;
        purchase_totals?: {
          quote_amount?: { amount?: number; currency?: string };
        };
      };
    }>('GET', `/reporter/api/v1/payments/${encodeURIComponent(tracker)}`);
    const info = data?.tracker;
    const quote = info?.purchase_totals?.quote_amount;
    return {
      tracker: String(info?.token || tracker),
      state: String(info?.state || ''),
      amount: typeof quote?.amount === 'number' ? quote.amount : null,
      currency: typeof quote?.currency === 'string' ? quote.currency : null,
    };
  }

  /** HMAC-SHA512 of the raw webhook body, hex, keyed with the endpoint's shared secret. */
  verifyWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    const secret = this.settings().webhookSecret;
    if (!secret || !rawBody?.length || !signature) return false;
    const expected = createHmac('sha512', secret).update(rawBody).digest('hex');
    return hashesMatch(expected, signature.trim().toLowerCase());
  }

  frontendResult(
    result: 'paid' | 'failed' | 'cancelled' | 'pending',
    orderId: string,
  ) {
    const base = (
      this.config.get<string>('frontendUrl') || 'http://localhost:5173'
    ).replace(/\/$/, '');
    const params = new URLSearchParams({ payment: result });
    if (orderId) params.set('order', orderId);
    return `${base}/marketplace?${params.toString()}`;
  }

  private async call<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const settings = this.settings();
    let response: Response;
    try {
      response = await fetch(`${settings.apiBase.replace(/\/$/, '')}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-SFPY-MERCHANT-SECRET': settings.secretKey,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      this.logger.warn(
        `SafePay ${method} ${path.split('?')[0]} failed: ${String(error)}`,
      );
      throw new BadGatewayException(
        'SafePay could not be reached. Please try again.',
      );
    }
    const json = (await response.json().catch(() => null)) as {
      data?: T;
      status?: { errors?: string[] };
    } | null;
    if (!response.ok || !json) {
      this.logger.warn(
        `SafePay ${method} ${path.startsWith('/reporter') ? '/reporter/…' : path} returned ${response.status}: ${(json?.status?.errors || []).join('; ').slice(0, 300)}`,
      );
      throw new BadGatewayException(
        response.status === 401
          ? 'SafePay rejected the merchant credentials.'
          : 'SafePay could not process this payment right now.',
      );
    }
    return json.data as T;
  }

  private settings(): Settings {
    return {
      apiKey: (this.config.get<string>('safepay.apiKey') || '').trim(),
      secretKey: (this.config.get<string>('safepay.secretKey') || '').trim(),
      webhookSecret: (
        this.config.get<string>('safepay.webhookSecret') || ''
      ).trim(),
      environment: (
        this.config.get<string>('safepay.environment') || 'sandbox'
      ).trim(),
      apiBase: (
        this.config.get<string>('safepay.apiBase') ||
        'https://sandbox.api.getsafepay.com'
      ).trim(),
      returnUrl: (this.config.get<string>('safepay.returnUrl') || '').trim(),
      cancelUrl: (this.config.get<string>('safepay.cancelUrl') || '').trim(),
    };
  }
}

function withParams(url: string, orderId: string, tracker: string) {
  const parsed = new URL(url);
  parsed.searchParams.set('order', orderId);
  parsed.searchParams.set('tracker', tracker);
  return parsed.toString();
}

export function hashesMatch(expected: string, received: string) {
  const left = Buffer.from(expected);
  const right = Buffer.from(received || '');
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
