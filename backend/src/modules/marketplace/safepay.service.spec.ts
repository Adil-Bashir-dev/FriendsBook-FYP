/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/require-await, @typescript-eslint/no-base-to-string -- test doubles for Mongo filters and fetch */
import { createHmac } from 'crypto';
import { SafepayService } from './safepay.service';

describe('SafepayService', () => {
  const values: Record<string, string> = {
    'safepay.apiKey': 'sec_test_key',
    'safepay.secretKey': 'secret_test',
    'safepay.webhookSecret': 'whsec_test',
    'safepay.environment': 'sandbox',
    'safepay.apiBase': 'https://sandbox.api.getsafepay.com',
    'safepay.returnUrl':
      'http://localhost:3000/api/marketplace/payments/safepay/return',
    'safepay.cancelUrl':
      'http://localhost:3000/api/marketplace/payments/safepay/cancel',
    frontendUrl: 'http://localhost:5173',
  };
  const config = { get: (key: string) => values[key] };
  let service: SafepayService;
  const realFetch = global.fetch;

  beforeEach(() => {
    service = new SafepayService(config as never);
  });

  afterEach(() => {
    global.fetch = realFetch;
  });

  it('converts PKR to paisa and refuses tiny or invalid totals', () => {
    expect(service.toMinorUnits(1500)).toBe(150000);
    expect(service.toMinorUnits(99.5)).toBe(9950);
    expect(() => service.toMinorUnits(0.5)).toThrow();
    expect(() => service.toMinorUnits(Number.NaN)).toThrow();
  });

  it('accepts only a webhook signed with the shared secret over the raw body', () => {
    const body = Buffer.from(
      '{"type":"payment.succeeded","data":{"tracker":"track_1"}}',
    );
    const good = createHmac('sha512', 'whsec_test').update(body).digest('hex');
    expect(service.verifyWebhook(body, good)).toBe(true);
    expect(service.verifyWebhook(body, good.toUpperCase())).toBe(true);
    expect(
      service.verifyWebhook(Buffer.from(`${body.toString()} `), good),
    ).toBe(false);
    expect(service.verifyWebhook(body, 'deadbeef')).toBe(false);
    expect(service.verifyWebhook(body, undefined)).toBe(false);
    expect(service.verifyWebhook(undefined, good)).toBe(false);
  });

  it('rejects every webhook when no shared secret is configured', () => {
    const noSecret = new SafepayService({
      get: (k: string) => (k === 'safepay.webhookSecret' ? '' : values[k]),
    } as never);
    const body = Buffer.from('{}');
    const sig = createHmac('sha512', '').update(body).digest('hex');
    expect(noSecret.verifyWebhook(body, sig)).toBe(false);
  });

  it('creates a server-priced session and returns the hosted /embedded/ checkout URL', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    global.fetch = jest.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const data = url.endsWith('/order/payments/v3/')
        ? { tracker: { token: 'track_abc-123', state: 'TRACKER_STARTED' } }
        : 'tbt_token';
      return {
        ok: true,
        status: 200,
        json: async () => ({ data }),
      } as Response;
    }) as never;

    const session = await service.startCheckout({
      orderId: 'order1',
      totalPkr: 2500,
    });

    const createBody = JSON.parse(String(calls[0].init.body));
    expect(createBody).toMatchObject({
      merchant_api_key: 'sec_test_key',
      amount: 250000,
      currency: 'PKR',
      mode: 'payment',
    });
    expect(
      (calls[0].init.headers as Record<string, string>)[
        'X-SFPY-MERCHANT-SECRET'
      ],
    ).toBe('secret_test');
    expect(calls[1].url).toBe(
      'https://sandbox.api.getsafepay.com/client/passport/v1/token',
    );
    const url = new URL(session.url);
    expect(url.origin + url.pathname).toBe(
      'https://sandbox.api.getsafepay.com/embedded/',
    );
    expect(url.searchParams.get('tracker')).toBe('track_abc-123');
    expect(url.searchParams.get('tbt')).toBe('tbt_token');
    expect(url.searchParams.get('environment')).toBe('sandbox');
    expect(url.searchParams.get('source')).toBe('hosted');
    const back = new URL(url.searchParams.get('redirect_url')!);
    expect(back.searchParams.get('tracker')).toBe('track_abc-123');
    expect(back.searchParams.get('order')).toBe('order1');
    expect(new URL(url.searchParams.get('cancel_url')!).pathname).toContain(
      '/safepay/cancel',
    );
  });

  it('reports a rejected credential as a gateway error without leaking details', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ status: { errors: ['unauthorized'] } }),
    })) as never;
    await expect(
      service.startCheckout({ orderId: 'o', totalPkr: 100 }),
    ).rejects.toThrow('SafePay rejected the merchant credentials.');
  });

  it('reads tracker state and amount from the reporter API', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          tracker: {
            token: 'track_x1234567',
            state: 'TRACKER_ENDED',
            purchase_totals: {
              quote_amount: { amount: 150000, currency: 'PKR' },
            },
          },
        },
      }),
    })) as never;
    await expect(service.fetchPayment('track_x1234567')).resolves.toEqual({
      tracker: 'track_x1234567',
      state: 'TRACKER_ENDED',
      amount: 150000,
      currency: 'PKR',
    });
  });
});
