import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ListingsService } from './listings.service';
import { OrderStatus } from './schemas/marketplace-order.schema';

describe('ListingsService inventory, views, and reviews', () => {
  const sellerId = new Types.ObjectId();
  const buyerId = new Types.ObjectId();
  const listingId = new Types.ObjectId();
  const orderId = new Types.ObjectId();

  let listingModel: {
    findById: jest.Mock;
    findByIdAndUpdate: jest.Mock;
    findOneAndUpdate: jest.Mock;
  };
  let orderModel: { findById: jest.Mock; findOneAndUpdate: jest.Mock; create: jest.Mock };
  let reviewModel: {
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    aggregate: jest.Mock;
  };
  let viewModel: { create: jest.Mock };
  let usersService: { findById: jest.Mock };
  let gateway: { emitToUsers: jest.Mock; emitToOnlineUsers: jest.Mock };
  let notifications: { createNotification: jest.Mock };
  let cartModel: {
    find: jest.Mock;
    findOneAndUpdate: jest.Mock;
    deleteOne: jest.Mock;
    deleteMany: jest.Mock;
  };
  let service: ListingsService;

  const listing = (quantity = 2, status = 'available') => ({
    _id: listingId,
    sellerId,
    status,
    quantity,
    viewCount: 0,
    title: 'Phone',
    description: 'A working phone for sale',
    price: 1000,
    category: 'Electronics',
    subcategory: '',
    condition: 'Used',
    location: 'Abbottabad',
    specifications: {},
    images: ['/uploads/phone.jpg'],
    createdAt: new Date(),
  });

  const order = (status = OrderStatus.PENDING, quantity = 1) => ({
    _id: orderId,
    buyerId,
    sellerId,
    listingId,
    title: 'Phone',
    imageUrl: '/uploads/phone.jpg',
    unitPrice: 1000,
    quantity,
    total: 1000 * quantity,
    status,
    createdAt: new Date(),
  });

  const chain = (value: unknown) => ({ exec: jest.fn().mockResolvedValue(value) });

  beforeEach(() => {
    listingModel = {
      findById: jest.fn().mockReturnValue(chain(listing())),
      findByIdAndUpdate: jest.fn().mockReturnValue(chain({ ...listing(), viewCount: 1 })),
      findOneAndUpdate: jest.fn().mockReturnValue(chain({ ...listing(1), quantity: 1, status: 'available' })),
    };
    orderModel = {
      findById: jest.fn().mockReturnValue(chain(order())),
      findOneAndUpdate: jest.fn().mockReturnValue(chain(order(OrderStatus.CANCELLED))),
      create: jest.fn().mockResolvedValue(order()),
    };
    reviewModel = {
      findOne: jest.fn().mockReturnValue(chain(null)),
      find: jest.fn().mockReturnValue({
        sort: () => ({ limit: () => chain([]) }),
      }),
      create: jest.fn().mockResolvedValue({}),
      aggregate: jest.fn().mockReturnValue(chain([{ avg: 4, count: 1 }])),
    };
    viewModel = { create: jest.fn().mockResolvedValue({}) };
    usersService = {
      findById: jest.fn().mockResolvedValue({ fullName: 'Adil Bashir', profilePicture: '' }),
    };
    gateway = { emitToUsers: jest.fn(), emitToOnlineUsers: jest.fn() };
    notifications = { createNotification: jest.fn().mockResolvedValue({}) };
    cartModel = {
      find: jest.fn().mockReturnValue(chain([])),
      findOneAndUpdate: jest.fn().mockReturnValue(chain(null)),
      deleteOne: jest.fn().mockReturnValue(chain(null)),
      deleteMany: jest.fn().mockReturnValue(chain(null)),
    };
    service = new ListingsService(
      listingModel as never,
      cartModel as never,
      orderModel as never,
      reviewModel as never,
      viewModel as never,
      usersService as never,
      {} as never,
      notifications as never,
      gateway as never,
    );
  });

  it('counts one view for a person and ignores the next open', async () => {
    const buyer = buyerId.toString();
    const first = await service.getVisible(listingId.toString(), buyer);
    listingModel.findById.mockReturnValue(chain({ ...listing(), viewCount: 1 }));
    viewModel.create.mockRejectedValueOnce({ code: 11000 });
    const second = await service.getVisible(listingId.toString(), buyer);

    expect(first.ad?.viewCount).toBe(1);
    expect(second.ad?.viewCount).toBe(1);
    expect(listingModel.findByIdAndUpdate).toHaveBeenCalledTimes(1);
    expect(gateway.emitToUsers).toHaveBeenCalledTimes(1);
    expect(gateway.emitToUsers.mock.calls[0][1]).toBe('marketplace:update');
  });

  it('does not count the owner opening their own product', async () => {
    const result = await service.getVisible(listingId.toString(), sellerId.toString());
    expect(viewModel.create).not.toHaveBeenCalled();
    expect(listingModel.findByIdAndUpdate).not.toHaveBeenCalled();
    expect(result.ad?.viewCount).toBe(0);
  });

  const delivery = {
    buyerName: 'Adil Bashir',
    phone: '03001234567',
    address: '12 Main Road',
    city: 'Abbottabad',
    postalCode: '22010',
    paymentMethod: 'cod',
  };

  it('saves the buyer and product when a cart row is created', async () => {
    await service.addToCart(buyerId.toString(), listingId.toString(), 1);
    expect(cartModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: expect.any(Types.ObjectId),
        listingId,
      }),
      {
        $set: { quantity: 1 },
        $setOnInsert: {
          userId: expect.any(Types.ObjectId),
          listingId,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
  });

  it('rejects buying more than the stock', async () => {
    await expect(
      service.checkout(buyerId.toString(), listingId.toString(), 3, delivery),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.checkout(buyerId.toString(), listingId.toString(), 3, delivery),
    ).rejects.toThrow('Checkout is for 1 item.');
    expect(listingModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects a negative quantity before changing stock', async () => {
    await expect(
      service.checkout(buyerId.toString(), listingId.toString(), -1, delivery),
    ).rejects.toThrow('Enter a valid quantity.');
    expect(listingModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('decrements the purchased quantity and marks the product sold at zero', async () => {
    await service.checkout(buyerId.toString(), listingId.toString(), 1, delivery);
    expect(listingModel.findOneAndUpdate.mock.calls[0][1][0].$set.quantity).toEqual({
      $subtract: ['$quantity', 1],
    });
    expect(orderModel.create).toHaveBeenCalledWith(expect.objectContaining({ quantity: 1 }));
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: sellerId.toString(),
        message: 'New order received for Phone.',
      }),
    );

    listingModel.findOneAndUpdate.mockReturnValue(chain({ ...listing(0), quantity: 0, status: 'sold' }));
    await service.checkout(buyerId.toString(), listingId.toString(), 1, delivery);
    expect(gateway.emitToOnlineUsers).toHaveBeenCalledWith(
      'marketplace:update',
      expect.objectContaining({ type: 'order', quantity: 0, status: 'sold' }),
    );
  });

  it('tells the buyer the order is confirmed only after the seller confirms', async () => {
    orderModel.findOneAndUpdate.mockReturnValue(chain({ ...order(OrderStatus.CONFIRMED), status: OrderStatus.CONFIRMED }));
    await service.updateStatus(sellerId.toString(), orderId.toString(), 'confirmed');
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: buyerId.toString(),
        message: 'Thank you! Your order for Phone has been confirmed and is expected to reach you within 3–5 days.',
      }),
    );
  });

  it('rejects confirming an order that is already confirmed', async () => {
    orderModel.findById.mockReturnValue(chain(order(OrderStatus.CONFIRMED)));
    await expect(
      service.updateStatus(sellerId.toString(), orderId.toString(), 'confirmed'),
    ).rejects.toThrow('This order is already confirmed.');
    expect(orderModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('restores the exact purchased quantity when an order is cancelled', async () => {
    listingModel.findByIdAndUpdate.mockReturnValue(chain({ ...listing(3), quantity: 3, status: 'available' }));
    await service.updateStatus(buyerId.toString(), orderId.toString(), 'cancelled');
    expect(listingModel.findByIdAndUpdate).toHaveBeenCalledWith(
      listingId,
      { $inc: { quantity: 1 }, $set: { status: 'available' } },
      { returnDocument: 'after' },
    );
  });

  it('lets the completed buyer review once and publishes the new rating', async () => {
    orderModel.findById.mockReturnValue(chain(order(OrderStatus.COMPLETED)));
    const result = await service.review(buyerId.toString(), orderId.toString(), 4, 'Great');
    expect(result).toEqual({ message: 'Review saved.', sellerRating: 4, reviewCount: 1 });
    expect(gateway.emitToOnlineUsers).toHaveBeenCalledWith(
      'marketplace:update',
      expect.objectContaining({ type: 'review', sellerRating: 4, reviewCount: 1 }),
    );
  });

  it('rejects a second review for the same order', async () => {
    orderModel.findById.mockReturnValue(chain(order(OrderStatus.COMPLETED)));
    reviewModel.findOne.mockReturnValue(chain({ _id: new Types.ObjectId() }));
    await expect(
      service.review(buyerId.toString(), orderId.toString(), 5, 'Again'),
    ).rejects.toThrow('You already reviewed this order.');
    expect(reviewModel.create).not.toHaveBeenCalled();
  });

  it('rejects a seller reviewing their own sale', async () => {
    orderModel.findById.mockReturnValue(chain(order(OrderStatus.COMPLETED)));
    await expect(
      service.review(sellerId.toString(), orderId.toString(), 5, 'Nice'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
