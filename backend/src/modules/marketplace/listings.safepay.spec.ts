/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access -- test doubles for Mongo filters and fetch */
import { Types } from 'mongoose';
import { ListingsService } from './listings.service';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from './schemas/marketplace-order.schema';

/** Minimal in-memory stand-in for the Mongo filters the payment code uses. */
function matches(
  doc: Record<string, any>,
  filter: Record<string, any>,
): boolean {
  return Object.entries(filter).every(([key, cond]) => {
    const value = doc[key];
    if (cond && typeof cond === 'object' && !(cond instanceof Types.ObjectId)) {
      if ('$in' in cond)
        return cond.$in.some((c: unknown) => String(c) === String(value));
      if ('$ne' in cond) return String(value) !== String(cond.$ne);
      if ('$gte' in cond) return Number(value) >= cond.$gte;
    }
    if (Array.isArray(value))
      return value.some((v) => String(v) === String(cond));
    return String(value) === String(cond);
  });
}
const chain = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

describe('ListingsService SafePay settlement', () => {
  const sellerId = new Types.ObjectId();
  const buyerId = new Types.ObjectId();
  const listingId = new Types.ObjectId();
  const orderId = new Types.ObjectId();
  const TRACKER = 'track_11111111-aaaa';

  let order: Record<string, any>;
  let listing: Record<string, any>;
  let notifications: { createNotification: jest.Mock };
  let gateway: { emitToUsers: jest.Mock; emitToOnlineUsers: jest.Mock };
  let safepay: {
    assertConfigured: jest.Mock;
    toMinorUnits: (n: number) => number;
    fetchPayment: jest.Mock;
    startCheckout: jest.Mock;
  };
  let service: ListingsService;

  const orderModel = {
    findOne: jest.fn((filter: Record<string, any>) =>
      chain(matches(order, filter) ? order : null),
    ),
    findById: jest.fn(() => chain(order)),
    findOneAndUpdate: jest.fn(
      (filter: Record<string, any>, update: Record<string, any>) => {
        if (!matches(order, filter)) return chain(null);
        Object.assign(order, update.$set || {});
        if (update.$addToSet?.safepayTrackers) {
          order.safepayTrackers = [
            ...new Set([
              ...(order.safepayTrackers || []),
              update.$addToSet.safepayTrackers,
            ]),
          ];
        }
        return chain({ ...order });
      },
    ),
    updateOne: jest.fn(
      (filter: Record<string, any>, update: Record<string, any>) => {
        if (matches(order, filter)) Object.assign(order, update.$set || {});
        return chain({});
      },
    ),
  };
  const listingModel = {
    findOneAndUpdate: jest.fn((filter: Record<string, any>) => {
      if (!matches(listing, filter)) return chain(null);
      listing.quantity -= 1;
      if (listing.quantity <= 0) listing.status = 'sold';
      return chain({ ...listing });
    }),
    findByIdAndUpdate: jest.fn((_id: unknown, update: Record<string, any>) => {
      listing.quantity += update.$inc?.quantity || 0;
      Object.assign(listing, update.$set || {});
      return chain({ ...listing });
    }),
  };

  const paid = (amount = 150000, currency = 'PKR') => ({
    tracker: TRACKER,
    state: 'TRACKER_ENDED',
    amount,
    currency,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    order = {
      _id: orderId,
      buyerId,
      sellerId,
      listingId,
      title: 'Phone',
      total: 1500,
      quantity: 1,
      status: OrderStatus.PENDING,
      paymentMethod: PaymentMethod.ONLINE,
      paymentStatus: PaymentStatus.PENDING,
      stockHeld: true,
      buyerName: 'Buyer',
      safepayTracker: TRACKER,
      safepayTrackers: [TRACKER],
    };
    listing = { _id: listingId, sellerId, quantity: 0, status: 'sold' };
    notifications = { createNotification: jest.fn().mockResolvedValue({}) };
    gateway = { emitToUsers: jest.fn(), emitToOnlineUsers: jest.fn() };
    safepay = {
      assertConfigured: jest.fn(),
      toMinorUnits: (n: number) => Math.round(n * 100),
      fetchPayment: jest.fn().mockResolvedValue(paid()),
      startCheckout: jest.fn().mockResolvedValue({
        tracker: 'track_22222222-bbbb',
        url: 'https://sandbox.api.getsafepay.com/embedded/?x=1',
      }),
    };
    service = new ListingsService(
      listingModel as never,
      {} as never,
      orderModel as never,
      { findOne: jest.fn(() => chain(null)) } as never,
      {} as never,
      {
        findById: jest.fn().mockResolvedValue({ fullName: 'Ayesha Buyer' }),
      } as never,
      {} as never,
      notifications as never,
      gateway as never,
      safepay as never,
    );
  });

  it('marks a verified payment paid and notifies the seller exactly once across repeated callbacks', async () => {
    const first = await service.settleSafepay(TRACKER, 'return');
    const webhook = await service.settleSafepay(TRACKER, 'webhook');
    const again = await service.settleSafepay(TRACKER, 'webhook');

    expect([first.result, webhook.result, again.result]).toEqual([
      'paid',
      'paid',
      'paid',
    ]);
    expect(order.paymentStatus).toBe(PaymentStatus.PAID);
    expect(order.paidAmount).toBe(1500);
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification.mock.calls[0][0]).toMatchObject({
      recipientId: sellerId.toString(),
      actorId: buyerId.toString(),
      type: 'order',
      referenceId: orderId.toString(),
    });
    expect(notifications.createNotification.mock.calls[0][0].message).toContain(
      'Ayesha Buyer paid PKR 1,500',
    );
    expect(listing.quantity).toBe(0);
    expect(listingModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(listingModel.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('never trusts the redirect: an unconfirmed tracker stays pending and keeps the stock', async () => {
    safepay.fetchPayment.mockResolvedValue({
      ...paid(),
      state: 'TRACKER_STARTED',
    });
    const outcome = await service.settleSafepay(TRACKER, 'return');
    expect(outcome.result).toBe('pending');
    expect(order.paymentStatus).toBe(PaymentStatus.PENDING);
    expect(order.stockHeld).toBe(true);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('rejects an underpaid or wrong-currency payment and releases stock once', async () => {
    safepay.fetchPayment.mockResolvedValue(paid(100000));
    const outcome = await service.settleSafepay(TRACKER, 'webhook');
    expect(outcome.result).toBe('failed');
    expect(order.paymentStatus).toBe(PaymentStatus.FAILED);
    expect(listing.quantity).toBe(1);
    expect(listing.status).toBe('available');
    await service.settleSafepay(TRACKER, 'webhook');
    expect(listing.quantity).toBe(1);
    expect(notifications.createNotification).not.toHaveBeenCalled();

    order.paymentStatus = PaymentStatus.PENDING;
    order.stockHeld = true;
    listing.quantity = 0;
    safepay.fetchPayment.mockResolvedValue(paid(150000, 'USD'));
    expect((await service.settleSafepay(TRACKER, 'return')).result).toBe(
      'failed',
    );
  });

  it('cancel releases the held unit exactly once and never notifies the seller', async () => {
    safepay.fetchPayment.mockResolvedValue({
      ...paid(),
      state: 'TRACKER_STARTED',
    });
    const a = await service.settleSafepay(TRACKER, 'cancel');
    const b = await service.settleSafepay(TRACKER, 'cancel');
    expect([a.result, b.result]).toEqual(['cancelled', 'cancelled']);
    expect(order.paymentStatus).toBe(PaymentStatus.FAILED);
    expect(order.stockHeld).toBe(false);
    expect(listing.quantity).toBe(1);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('ignores unknown or malformed trackers', async () => {
    expect(
      (await service.settleSafepay('track_99999999-zzzz', 'webhook')).result,
    ).toBe('failed');
    expect(
      (await service.settleSafepay('not-a-tracker', 'webhook')).result,
    ).toBe('failed');
    expect(safepay.fetchPayment).not.toHaveBeenCalled();
    expect(order.paymentStatus).toBe(PaymentStatus.PENDING);
  });

  it('a failure webhook from an older attempt does not undo the current attempt', async () => {
    order.safepayTracker = 'track_22222222-bbbb';
    order.safepayTrackers = [TRACKER, 'track_22222222-bbbb'];
    safepay.fetchPayment.mockResolvedValue({
      ...paid(),
      state: 'TRACKER_STARTED',
    });
    await service.settleSafepay(TRACKER, 'webhook-failed');
    expect(order.paymentStatus).toBe(PaymentStatus.PENDING);
    expect(order.stockHeld).toBe(true);
  });

  it('retry after a cancel re-reserves stock once and opens a new session', async () => {
    safepay.fetchPayment.mockResolvedValue({
      ...paid(),
      state: 'TRACKER_STARTED',
    });
    await service.settleSafepay(TRACKER, 'cancel');
    expect(listing.quantity).toBe(1);

    const started = await service.startSafepay(
      buyerId.toString(),
      orderId.toString(),
    );
    expect(started.url).toContain('/embedded/');
    expect(listing.quantity).toBe(0);
    expect(order.stockHeld).toBe(true);
    expect(order.paymentStatus).toBe(PaymentStatus.PENDING);
    expect(order.safepayTracker).toBe('track_22222222-bbbb');
    expect(order.safepayTrackers).toEqual([TRACKER, 'track_22222222-bbbb']);
    expect(safepay.startCheckout).toHaveBeenCalledWith({
      orderId: orderId.toString(),
      totalPkr: 1500,
    });
  });

  it('retry does not charge twice when the previous attempt was actually paid', async () => {
    const started = await service.startSafepay(
      buyerId.toString(),
      orderId.toString(),
    );
    expect(started).toEqual({ alreadyPaid: true, url: null });
    expect(safepay.startCheckout).not.toHaveBeenCalled();
    expect(order.paymentStatus).toBe(PaymentStatus.PAID);
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
  });

  it('a payment that lands after a cancel takes the unit back before marking paid', async () => {
    safepay.fetchPayment.mockResolvedValueOnce({
      ...paid(),
      state: 'TRACKER_STARTED',
    });
    await service.settleSafepay(TRACKER, 'cancel');
    expect(listing.quantity).toBe(1);
    const late = await service.settleSafepay(TRACKER, 'webhook');
    expect(late.result).toBe('paid');
    expect(listing.quantity).toBe(0);
    expect(order.stockHeld).toBe(true);
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
  });

  it('refuses to start SafePay for someone else’s order or a COD order', async () => {
    await expect(
      service.startSafepay(new Types.ObjectId().toString(), orderId.toString()),
    ).rejects.toThrow();
    order.paymentMethod = PaymentMethod.COD;
    await expect(
      service.startSafepay(buyerId.toString(), orderId.toString()),
    ).rejects.toThrow('paid on delivery');
  });
});
