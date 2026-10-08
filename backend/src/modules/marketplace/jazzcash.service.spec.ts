import { ConfigService } from '@nestjs/config';
import { JazzCashService, secureHash } from './jazzcash.service';

describe('JazzCashService', () => {
  const service = new JazzCashService(new ConfigService({
    JAZZCASH_MERCHANT_ID: 'MC123',
    JAZZCASH_PASSWORD: 'secret',
    JAZZCASH_INTEGRITY_SALT: 'salt',
    FRONTEND_URL: 'http://localhost:5173',
  }));

  it('accepts a payment that covers the order and rejects a smaller one', () => {
    expect(service.coversOrder(1500, '150000')).toBe(true);
    expect(service.coversOrder(1500, '150001')).toBe(true);
    expect(service.coversOrder(1500, '149999')).toBe(false);
    expect(service.coversOrder(1500, '1500')).toBe(false);
    expect(service.coversOrder(1500, '1500.00')).toBe(false);
  });

  it('verifies the returned hash and rejects a changed amount', () => {
    const fields = {
      pp_Amount: '150000',
      pp_ResponseCode: '000',
      pp_TxnRefNo: 'T20261008120000001',
      ppmpf_1: 'order1',
    };
    const signed = { ...fields, pp_SecureHash: secureHash(fields, 'salt') };
    expect(service.verifyReturn(signed)).toBe(true);
    expect(service.verifyReturn({ ...signed, pp_Amount: '1' })).toBe(false);
  });

  it('builds the return page without merchant secrets', () => {
    const url = service.frontendResult('failed', 'order1', 'underpaid');
    expect(url).toBe('http://localhost:5173/marketplace?payment=failed&order=order1&reason=underpaid');
    expect(url).not.toContain('secret');
    expect(url).not.toContain('salt');
  });
});
