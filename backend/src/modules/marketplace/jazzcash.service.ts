import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const SUCCESS_CODE = '000';

@Injectable()
export class JazzCashService {
  constructor(private readonly config: ConfigService) {}

  assertConfigured() {
    const settings = this.settings();
    if (!settings.merchantId || !settings.password || !settings.integritySalt) {
      throw new ServiceUnavailableException('JazzCash is not configured.');
    }
    return settings;
  }

  createTxnRef(now = new Date()) {
    return `T${pakistanStamp(now)}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;
  }

  toPaisa(totalPkr: number) {
    const paisa = Math.round(Number(totalPkr) * 100);
    if (!Number.isInteger(paisa) || paisa < 100) {
      throw new ServiceUnavailableException('This order amount cannot be paid online.');
    }
    return paisa;
  }

  coversOrder(totalPkr: number, ppAmount: string) {
    const required = Math.round(Number(totalPkr) * 100);
    if (!/^\d+$/.test(ppAmount || '')) return false;
    const paid = Number(ppAmount);
    return Number.isInteger(required) && required > 0 && Number.isInteger(paid) && paid >= required;
  }

  checkoutForm(input: {
    totalPkr: number;
    txnRefNo: string;
    billReference: string;
    description: string;
    orderId: string;
  }) {
    const settings = this.assertConfigured();
    const now = new Date();
    const fields: Record<string, string> = {
      pp_Version: '1.1',
      pp_TxnType: 'MWALLET',
      pp_Language: 'EN',
      pp_MerchantID: settings.merchantId,
      pp_Password: settings.password,
      pp_TxnRefNo: input.txnRefNo,
      pp_Amount: String(this.toPaisa(input.totalPkr)),
      pp_TxnCurrency: 'PKR',
      pp_TxnDateTime: pakistanStamp(now),
      pp_BillReference: input.billReference,
      pp_Description: input.description.replace(/[^\w .,-]/g, '').slice(0, 150) || 'FriendsBook order',
      pp_TxnExpiryDateTime: pakistanStamp(new Date(now.getTime() + 3 * 60 * 60 * 1000)),
      pp_ReturnURL: settings.returnUrl,
      ppmpf_1: input.orderId,
    };
    fields.pp_SecureHash = secureHash(fields, settings.integritySalt);
    return autoPost(settings.postUrl, fields);
  }

  verifyReturn(payload: Record<string, string>) {
    const settings = this.assertConfigured();
    const received = String(payload.pp_SecureHash || '');
    const expected = secureHash(payload, settings.integritySalt);
    return hashesMatch(expected, received);
  }

  isSuccessfulCode(code: string) {
    return code === SUCCESS_CODE;
  }

  frontendResult(payment: 'paid' | 'failed', orderId: string, reason?: string) {
    const base = (this.config.get<string>('FRONTEND_URL') || process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
    const params = new URLSearchParams({ payment, order: orderId });
    if (reason) params.set('reason', reason);
    return `${base}/marketplace?${params.toString()}`;
  }

  private settings() {
    return {
      merchantId: this.config.get<string>('JAZZCASH_MERCHANT_ID') || process.env.JAZZCASH_MERCHANT_ID || '',
      password: this.config.get<string>('JAZZCASH_PASSWORD') || process.env.JAZZCASH_PASSWORD || '',
      integritySalt: this.config.get<string>('JAZZCASH_INTEGRITY_SALT') || process.env.JAZZCASH_INTEGRITY_SALT || '',
      returnUrl:
        this.config.get<string>('JAZZCASH_RETURN_URL') ||
        process.env.JAZZCASH_RETURN_URL ||
        'http://localhost:3000/api/marketplace/payments/jazzcash/return',
      postUrl:
        this.config.get<string>('JAZZCASH_POST_URL') ||
        process.env.JAZZCASH_POST_URL ||
        'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform',
    };
  }
}

export function secureHash(fields: Record<string, string>, integritySalt: string) {
  const values = Object.keys(fields)
    .filter((key) => key.startsWith('pp') && key !== 'pp_SecureHash')
    .sort()
    .map((key) => String(fields[key] ?? '').trim())
    .filter((value) => value.length > 0);
  const message = [integritySalt, ...values].join('&');
  return createHmac('sha256', integritySalt).update(message).digest('hex').toUpperCase();
}

export function hashesMatch(expected: string, received: string) {
  const left = Buffer.from(expected);
  const right = Buffer.from(received || '');
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function pakistanStamp(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${read('year')}${read('month')}${read('day')}${read('hour')}${read('minute')}${read('second')}`;
}

function autoPost(action: string, fields: Record<string, string>) {
  const inputs = Object.entries(fields)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}" />`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>JazzCash</title></head><body><p>Redirecting to JazzCash…</p><form id="jazzcash" method="post" action="${escapeHtml(action)}">${inputs}</form><script>document.getElementById('jazzcash').submit();</script></body></html>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
