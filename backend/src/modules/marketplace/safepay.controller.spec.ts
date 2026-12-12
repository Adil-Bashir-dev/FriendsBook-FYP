import { createHmac } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ListingsService } from './listings.service';
import { SafepayController } from './safepay.controller';
import { SafepayService } from './safepay.service';

describe('SafepayController over HTTP', () => {
  let app: INestApplication;
  const settleSafepay = jest.fn();
  const values: Record<string, string> = {
    'safepay.webhookSecret': 'whsec_controller_test',
    frontendUrl: 'http://localhost:5173',
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SafepayController],
      providers: [
        SafepayService,
        { provide: ConfigService, useValue: { get: (k: string) => values[k] } },
        { provide: ListingsService, useValue: { settleSafepay } },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => settleSafepay.mockReset());

  const sign = (body: string) =>
    createHmac('sha512', 'whsec_controller_test').update(body).digest('hex');

  it('accepts a correctly signed webhook and settles its tracker', async () => {
    settleSafepay.mockResolvedValue({ result: 'paid', orderId: 'o1' });
    const body = JSON.stringify({
      type: 'payment.succeeded',
      data: { tracker: 'track_aaaaaaaa-1111', metadata: { order_id: 'o1' } },
    });
    const res = await request(app.getHttpServer())
      .post('/api/marketplace/payments/safepay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-SFPY-SIGNATURE', sign(body))
      .send(body);
    expect(res.status).toBe(200);
    expect(settleSafepay).toHaveBeenCalledWith(
      'track_aaaaaaaa-1111',
      'webhook',
      'o1',
    );
  });

  it('rejects a forged or missing signature without touching any order', async () => {
    const body = JSON.stringify({
      type: 'payment.succeeded',
      data: { tracker: 'track_aaaaaaaa-1111' },
    });
    const forged = await request(app.getHttpServer())
      .post('/api/marketplace/payments/safepay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-SFPY-SIGNATURE', sign(`${body} `))
      .send(body);
    const missing = await request(app.getHttpServer())
      .post('/api/marketplace/payments/safepay/webhook')
      .set('Content-Type', 'application/json')
      .send(body);
    expect(forged.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(settleSafepay).not.toHaveBeenCalled();
  });

  it('maps failure webhooks and ignores other event types', async () => {
    settleSafepay.mockResolvedValue({ result: 'failed', orderId: 'o1' });
    const failed = JSON.stringify({
      type: 'payment.failed',
      data: { tracker: 'track_aaaaaaaa-1111' },
    });
    await request(app.getHttpServer())
      .post('/api/marketplace/payments/safepay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-SFPY-SIGNATURE', sign(failed))
      .send(failed)
      .expect(200);
    expect(settleSafepay).toHaveBeenLastCalledWith(
      'track_aaaaaaaa-1111',
      'webhook-failed',
      '',
    );
    const other = JSON.stringify({ type: 'payment.created', data: {} });
    await request(app.getHttpServer())
      .post('/api/marketplace/payments/safepay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-SFPY-SIGNATURE', sign(other))
      .send(other)
      .expect(200);
    expect(settleSafepay).toHaveBeenCalledTimes(1);
  });

  it('redirects the buyer to the Marketplace with the verified result', async () => {
    settleSafepay.mockResolvedValue({
      result: 'paid',
      orderId: '0123456789abcdef01234567',
    });
    const ok = await request(app.getHttpServer()).get(
      '/api/marketplace/payments/safepay/return?tracker=track_aaaaaaaa-1111&order=0123456789abcdef01234567',
    );
    expect(ok.status).toBe(302);
    expect(ok.headers.location).toBe(
      'http://localhost:5173/marketplace?payment=paid&order=0123456789abcdef01234567',
    );

    settleSafepay.mockRejectedValue(new Error('SafePay down'));
    const down = await request(app.getHttpServer()).get(
      '/api/marketplace/payments/safepay/return?tracker=track_aaaaaaaa-1111&order=0123456789abcdef01234567',
    );
    expect(down.headers.location).toContain('payment=pending');
  });

  it('a cancel link without the tracker changes nothing', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/marketplace/payments/safepay/cancel?order=0123456789abcdef01234567',
    );
    expect(res.headers.location).toContain('payment=cancelled');
    expect(settleSafepay).not.toHaveBeenCalled();
  });
});
