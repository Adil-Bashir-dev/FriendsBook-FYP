import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MARKETPLACE_CATEGORIES } from '../../common/constants/marketplace.constants';
import { MediaService } from '../media/media.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import { CartItem, CartItemDocument } from './schemas/cart-item.schema';
import {
  Listing,
  ListingCondition,
  ListingDocument,
  ListingStatus,
} from './schemas/listing.schema';
import { ListingReview, ListingReviewDocument } from './schemas/listing-review.schema';
import { SAFEPAY_PAID_STATE, SafepayService } from './safepay.service';
import { ListingView, ListingViewDocument } from './schemas/listing-view.schema';
import {
  MarketplaceOrder,
  MarketplaceOrderDocument,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from './schemas/marketplace-order.schema';

const CONDITIONS = new Set<string>(Object.values(ListingCondition));
const MAX_IMAGES = 6;

export type ListingInput = {
  title?: string;
  description?: string;
  price?: string | number;
  category?: string;
  subcategory?: string;
  condition?: string;
  location?: string;
  quantity?: string | number;
  status?: string;
  specifications?: string | Record<string, string>;
  imagePlan?: string | string[];
};

type CatalogAd = Record<string, unknown>;

@Injectable()
export class ListingsService {
  constructor(
    @InjectModel(Listing.name) private readonly listingModel: Model<ListingDocument>,
    @InjectModel(CartItem.name) private readonly cartModel: Model<CartItemDocument>,
    @InjectModel(MarketplaceOrder.name)
    private readonly orderModel: Model<MarketplaceOrderDocument>,
    @InjectModel(ListingReview.name)
    private readonly reviewModel: Model<ListingReviewDocument>,
    @InjectModel(ListingView.name)
    private readonly viewModel: Model<ListingViewDocument>,
    private readonly usersService: UsersService,
    private readonly mediaService: MediaService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly safepayService?: SafepayService,
  ) {}

  private readonly logger = new Logger(ListingsService.name);

  async findPublic(input: {
    category?: string;
    location?: string;
    q?: string;
    interests?: string[];
  }) {
    const filter: Record<string, unknown> = { status: ListingStatus.AVAILABLE };
    const category = (input.category || '').trim();
    const location = (input.location || '').trim();
    const q = (input.q || '').trim();
    if (category) filter.category = category;
    if (location) filter.location = new RegExp(`^${escapeRegex(location)}$`, 'i');
    if (q) {
      const pattern = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: pattern }, { description: pattern }, { subcategory: pattern }];
    }
    const docs = await this.listingModel.find(filter).sort({ createdAt: -1 }).limit(200).exec();
    const interests = (input.interests || []).map((item) => item.toLowerCase());
    const matched =
      !category && interests.length
        ? docs.filter((doc) => interests.includes(doc.category.toLowerCase()))
        : [];
    const chosen = matched.length > 0 ? matched : docs;
    return Promise.all(chosen.map((doc) => this.toAd(doc)));
  }

  combine(
    local: CatalogAd[],
    external: {
      ads?: CatalogAd[];
      page?: number;
      limit?: number;
      total?: number;
      hasMore?: boolean;
      fromCache?: boolean;
      widened?: boolean;
      personalization?: unknown;
      disclaimer?: string;
      categories?: string[];
      message?: string;
      suggestions?: unknown;
      unavailable?: boolean;
    },
    query: { page?: number; limit?: number; sort?: string },
  ) {
    const seen = new Set(local.map((ad) => String(ad.externalId)));
    const extras = (external.ads || []).filter((ad) => !seen.has(String(ad.externalId)));
    const ads = sortAds([...local, ...extras], query.sort);
    const page = Math.max(query.page || external.page || 1, 1);
    const limit = Math.min(Math.max(query.limit || external.limit || 12, 1), 50);
    const start = (page - 1) * limit;
    const message =
      ads.length > 0 &&
      typeof external.message === 'string' &&
      external.message.startsWith('No ads found')
        ? undefined
        : external.message;
    return {
      ...external,
      message,
      ads: ads.slice(start, start + limit),
      page,
      limit,
      total: ads.length,
      hasMore: start + limit < ads.length,
      categories: external.categories?.length ? external.categories : [...MARKETPLACE_CATEGORIES],
    };
  }

  async getVisible(id: string, viewerId: string) {
    const doc = await this.findListing(id);
    if (!doc) return null;
    const owner = doc.sellerId.toString() === viewerId;
    if (doc.status === ListingStatus.DRAFT && !owner) return null;
    if (!owner && Types.ObjectId.isValid(viewerId)) {
      const viewCount = await this.recordUniqueView(doc._id, viewerId);
      if (viewCount != null) {
        doc.viewCount = viewCount;
        this.emitToSeller(doc.sellerId.toString(), {
          type: 'view',
          listingId: doc._id.toString(),
          viewCount,
          sellerId: doc.sellerId.toString(),
        });
      }
    }
    return { ad: await this.toAd(doc, viewerId) };
  }

  async mine(userId: string) {
    const docs = await this.listingModel
      .find({ sellerId: new Types.ObjectId(userId) })
      .sort({ updatedAt: -1 })
      .exec();
    return { listings: await Promise.all(docs.map((doc) => this.toAd(doc, userId))) };
  }

  async create(userId: string, input: ListingInput, files: Express.Multer.File[]) {
    const data = this.parseInput(input, true);
    const images = await this.saveImages(files);
    if (data.status === ListingStatus.AVAILABLE && images.length === 0) {
      throw new BadRequestException('Add at least one product image before publishing.');
    }
    const doc = await this.listingModel.create({
      ...data,
      sellerId: new Types.ObjectId(userId),
      images,
      currency: 'PKR',
    });
    const listing = await this.toAd(doc, userId);
    this.broadcastListing(listing);
    return { listing };
  }

  async update(userId: string, id: string, input: ListingInput, files: Express.Multer.File[]) {
    const doc = await this.requireOwner(userId, id);
    const data = this.parseInput(input, false);
    const uploaded = await this.saveImages(files);
    const images = this.orderImages(input.imagePlan, doc.images, uploaded);
    const status = data.status || doc.status;
    if (status === ListingStatus.AVAILABLE && images.length === 0) {
      throw new BadRequestException('Add at least one product image before publishing.');
    }
    Object.assign(doc, data, { images, status });
    await doc.save();
    const listing = await this.toAd(doc, userId);
    this.broadcastListing(listing);
    return { listing };
  }

  async remove(userId: string, id: string) {
    const doc = await this.requireOwner(userId, id);
    await this.cartModel.deleteMany({ listingId: doc._id }).exec();
    const listingId = doc._id.toString();
    await doc.deleteOne();
    this.broadcastMarket({ type: 'listing_removed', listingId });
    return { message: 'Listing deleted.' };
  }

  async markSold(userId: string, id: string) {
    const doc = await this.requireOwner(userId, id);
    doc.status = ListingStatus.SOLD;
    await doc.save();
    await this.cartModel.deleteMany({ listingId: doc._id }).exec();
    const listing = await this.toAd(doc, userId);
    this.broadcastListing(listing);
    return { listing };
  }

  async cart(userId: string) {
    const items = await this.cartModel.find({ userId: new Types.ObjectId(userId) }).exec();
    const listings = await Promise.all(
      items.map(async (item) => {
        const listing = await this.listingModel.findById(item.listingId).exec();
        if (!listing) return null;
        return {
          quantity: item.quantity,
          listing: await this.toAd(listing, userId),
        };
      }),
    );
    return { items: listings.filter(Boolean) };
  }

  async addToCart(userId: string, listingId: string, quantity = 1) {
    const qty = this.purchaseQuantity(quantity);
    const listing = await this.requirePurchasable(userId, listingId, qty);
    const userObjectId = new Types.ObjectId(userId);
    await this.cartModel
      .findOneAndUpdate(
        { userId: userObjectId, listingId: listing._id },
        {
          $set: { quantity: qty },
          $setOnInsert: { userId: userObjectId, listingId: listing._id },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
    return this.cart(userId);
  }

  async removeFromCart(userId: string, listingId: string) {
    if (!Types.ObjectId.isValid(listingId)) {
      throw new BadRequestException('Invalid listing.');
    }
    await this.cartModel
      .deleteOne({
        userId: new Types.ObjectId(userId),
        listingId: new Types.ObjectId(listingId),
      })
      .exec();
    return this.cart(userId);
  }

  async checkout(
    userId: string,
    listingId: string | undefined,
    quantity: number | undefined,
    details: CheckoutDetails,
  ) {
    const delivery = this.parseCheckout(details);
    const lines = listingId
      ? [{ listingId, quantity: quantity == null ? 1 : quantity }]
      : (await this.cartModel.find({ userId: new Types.ObjectId(userId) }).exec()).map(
          (item) => ({
            listingId: item.listingId.toString(),
            quantity: item.quantity,
          }),
        );
    if (!lines.length) throw new BadRequestException('Your cart is empty.');
    if (delivery.paymentMethod === PaymentMethod.ONLINE) {
      if (lines.length !== 1) {
        throw new BadRequestException('Pay Online is for one product.');
      }
      this.requireSafepay().assertConfigured();
    }
    const orders = [];
    for (const line of lines) {
      orders.push(await this.placeOrder(userId, line.listingId, line.quantity, delivery));
    }
    if (!listingId) {
      await this.cartModel.deleteMany({ userId: new Types.ObjectId(userId) }).exec();
    } else {
      await this.cartModel
        .deleteOne({
          userId: new Types.ObjectId(userId),
          listingId: new Types.ObjectId(listingId),
        })
        .exec();
    }
    return { message: 'Order submitted.', orders };
  }

  async myOrders(userId: string) {
    const docs = await this.orderModel
      .find({ buyerId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .exec();
    return { orders: await Promise.all(docs.map((doc) => this.toOrder(doc, userId))) };
  }

  async mySales(userId: string) {
    const docs = await this.orderModel
      .find({ sellerId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .exec();
    return { orders: await Promise.all(docs.map((doc) => this.toOrder(doc, userId))) };
  }

  async getOrder(userId: string, id: string) {
    const doc = await this.requireOrderParty(userId, id);
    return { order: await this.toOrder(doc, userId) };
  }

  /**
   * Starts (or retries) a SafePay payment for one pending online order.
   * The amount always comes from the saved order, never from the client.
   */
  async startSafepay(userId: string, orderId: string) {
    const safepay = this.requireSafepay();
    let order = await this.requireBuyerOrder(userId, orderId);
    if (order.paymentMethod !== PaymentMethod.ONLINE) {
      throw new BadRequestException('This order is paid on delivery.');
    }
    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException('This order can no longer be paid.');
    }
    if (order.paymentStatus === PaymentStatus.PAID) {
      throw new BadRequestException('This order is already paid.');
    }
    safepay.assertConfigured();

    // A retry after an earlier attempt that may have gone through: settle it instead of charging twice.
    if (order.safepayTracker) {
      const previous = await this.settleSafepay(order.safepayTracker, 'retry', orderId);
      if (previous.result === 'paid') {
        return { alreadyPaid: true, url: null };
      }
      order = await this.requireBuyerOrder(userId, orderId);
    }

    if (order.stockHeld === false) {
      order = await this.reserveHeldUnit(order);
    }

    const session = await safepay.startCheckout({
      orderId: order._id.toString(),
      totalPkr: order.total,
    });
    const saved = await this.orderModel
      .findOneAndUpdate(
        {
          _id: order._id,
          paymentMethod: PaymentMethod.ONLINE,
          paymentStatus: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
          status: OrderStatus.PENDING,
        },
        {
          $set: {
            paymentProvider: 'safepay',
            safepayTracker: session.tracker,
            safepayState: 'TRACKER_STARTED',
            paymentStatus: PaymentStatus.PENDING,
          },
          $addToSet: { safepayTrackers: session.tracker },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!saved) {
      throw new BadRequestException('This order can no longer be paid.');
    }
    return { alreadyPaid: false, url: session.url };
  }

  /**
   * Single place where a SafePay result changes an order. Used by the return
   * redirect, the cancel redirect, a retry, and signed webhooks. The state and
   * amount always come from SafePay's server, never from query parameters.
   * Safe to call repeatedly: only one call can move an order to paid.
   */
  async settleSafepay(
    tracker: string,
    source: 'return' | 'cancel' | 'webhook' | 'webhook-failed' | 'retry',
    orderHint = '',
  ): Promise<{ result: 'paid' | 'failed' | 'cancelled' | 'pending'; orderId: string }> {
    const safepay = this.requireSafepay();
    const cleanTracker = String(tracker || '').trim();
    const order = /^track_[A-Za-z0-9-]{8,80}$/.test(cleanTracker)
      ? await this.orderModel.findOne({ safepayTrackers: cleanTracker }).exec()
      : null;
    const hintId = Types.ObjectId.isValid(orderHint) ? orderHint : '';
    if (!order || order.paymentMethod !== PaymentMethod.ONLINE) {
      return { result: source === 'cancel' ? 'cancelled' : 'failed', orderId: hintId };
    }
    const orderId = order._id.toString();
    if (order.paymentStatus === PaymentStatus.PAID) {
      return { result: 'paid', orderId };
    }

    const payment = await safepay.fetchPayment(cleanTracker);

    if (payment.state === SAFEPAY_PAID_STATE) {
      const expected = safepay.toMinorUnits(order.total);
      if (
        (payment.amount !== null && payment.amount < expected) ||
        (payment.currency !== null && payment.currency.toUpperCase() !== 'PKR')
      ) {
        this.logger.warn(
          `SafePay amount mismatch for order ${orderId}: expected ${expected} PKR, got ${payment.amount} ${payment.currency}`,
        );
        await this.failSafepay(order, cleanTracker, 'AMOUNT_MISMATCH');
        return { result: 'failed', orderId };
      }
      return this.markSafepayPaid(order, cleanTracker, payment.state);
    }

    if (source === 'cancel' || source === 'webhook-failed') {
      // Only the attempt that is still current may release stock; a stale attempt must not undo a newer one.
      await this.failSafepay(order, cleanTracker, payment.state || 'NOT_PAID');
      return { result: source === 'cancel' ? 'cancelled' : 'failed', orderId };
    }
    // The buyer came back but SafePay has not confirmed yet. Keep the stock; a webhook or retry settles it.
    return { result: 'pending', orderId };
  }

  private async markSafepayPaid(
    order: MarketplaceOrderDocument,
    tracker: string,
    state: string,
  ): Promise<{ result: 'paid' | 'failed'; orderId: string }> {
    const orderId = order._id.toString();
    let current = order;
    if (current.stockHeld === false) {
      // The attempt was released (cancel or failure) and then paid after all: take the unit back.
      try {
        current = await this.reserveHeldUnit(current);
      } catch {
        this.logger.error(
          `SafePay paid order ${orderId} (tracker ${tracker}) but the item is no longer in stock. Refund needed.`,
        );
        await this.orderModel
          .updateOne({ _id: current._id }, { $set: { safepayState: `${state}_NO_STOCK` } })
          .exec();
        return { result: 'failed', orderId };
      }
    }
    const paid = await this.orderModel
      .findOneAndUpdate(
        {
          _id: current._id,
          paymentMethod: PaymentMethod.ONLINE,
          paymentStatus: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
          status: OrderStatus.PENDING,
          stockHeld: { $ne: false },
        },
        {
          $set: {
            paymentStatus: PaymentStatus.PAID,
            paymentProvider: 'safepay',
            paidAmount: current.total,
            paidAt: new Date(),
            safepayTracker: tracker,
            safepayState: state,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!paid) {
      const latest = await this.orderModel.findById(current._id).exec();
      if (latest?.paymentStatus === PaymentStatus.PAID) {
        return { result: 'paid', orderId };
      }
      this.logger.error(
        `SafePay paid order ${orderId} (tracker ${tracker}) but the order is ${latest?.status}. Refund needed.`,
      );
      return { result: 'failed', orderId };
    }
    // Exactly one caller reaches this point per order, so the seller is notified once.
    const buyer = await this.usersService.findById(paid.buyerId.toString());
    await this.notify(
      paid.sellerId.toString(),
      paid.buyerId.toString(),
      orderId,
      `New order received for ${paid.title}. ${buyer?.fullName || paid.buyerName || 'A buyer'} paid PKR ${Number(paid.total).toLocaleString()} online.`,
    );
    this.broadcastMarket({
      type: 'order',
      listingId: paid.listingId.toString(),
      orderId,
      status: paid.status,
      paymentStatus: paid.paymentStatus,
    });
    return { result: 'paid', orderId };
  }

  private async failSafepay(order: MarketplaceOrderDocument, tracker: string, state: string) {
    const failed = await this.orderModel
      .findOneAndUpdate(
        {
          _id: order._id,
          paymentMethod: PaymentMethod.ONLINE,
          paymentStatus: PaymentStatus.PENDING,
          safepayTracker: tracker,
        },
        { $set: { paymentStatus: PaymentStatus.FAILED, safepayState: state.slice(0, 60) } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!failed) return;
    const restored = await this.releaseStock(failed);
    this.broadcastMarket({
      type: 'order',
      listingId: failed.listingId.toString(),
      orderId: failed._id.toString(),
      status: failed.status,
      paymentStatus: failed.paymentStatus,
      ...(restored ? { quantity: restored.quantity, listingStatus: restored.status } : {}),
    });
  }

  async updateStatus(userId: string, id: string, status: string) {
    const doc = await this.requireOrderParty(userId, id);
    const next = status as OrderStatus;
    const isSeller = doc.sellerId.toString() === userId;
    const isBuyer = doc.buyerId.toString() === userId;
    if (doc.status === OrderStatus.COMPLETED || doc.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('This order can no longer change.');
    }
    if (next === OrderStatus.CONFIRMED && doc.status !== OrderStatus.PENDING) {
      throw new BadRequestException('This order is already confirmed.');
    }
    if (
      next === OrderStatus.CONFIRMED &&
      doc.paymentMethod === PaymentMethod.ONLINE &&
      doc.paymentStatus !== PaymentStatus.PAID
    ) {
      throw new BadRequestException('This order is not paid yet.');
    }
    const sellerSteps = [OrderStatus.CONFIRMED, OrderStatus.CANCELLED];
    const allowed =
      (isSeller && sellerSteps.includes(next)) ||
      (isBuyer && next === OrderStatus.CANCELLED && doc.status === OrderStatus.PENDING);
    if (!allowed) throw new ForbiddenException('You cannot set that order status.');
    const updated = await this.orderModel
      .findOneAndUpdate(
        { _id: doc._id, status: doc.status },
        {
          $set: {
            status: next,
            ...(next === OrderStatus.CANCELLED && doc.paymentStatus !== PaymentStatus.PAID
              ? { paymentStatus: PaymentStatus.CANCELLED }
              : {}),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) throw new BadRequestException('This order can no longer change.');
    let quantity: number | undefined;
    let listingStatus: string | undefined;
    if (next === OrderStatus.CANCELLED) {
      const restored = await this.releaseStock(updated);
      quantity = restored?.quantity;
      listingStatus = restored?.status;
    }
    const sellerAlreadyKnows = doc.paymentMethod !== PaymentMethod.ONLINE || doc.paymentStatus === PaymentStatus.PAID;
    const recipient = isSeller ? updated.buyerId.toString() : updated.sellerId.toString();
    const message =
      next === OrderStatus.CONFIRMED
        ? `Thank you! Your order for ${updated.title} has been confirmed and is expected to reach you within 3–5 days.`
        : `Your order for ${updated.title} is now ${updated.status}.`;
    if (next === OrderStatus.CONFIRMED || sellerAlreadyKnows) {
      await this.notify(
        recipient,
        userId,
        updated._id.toString(),
        message,
      );
    }
    this.broadcastMarket({
      type: 'order',
      listingId: updated.listingId.toString(),
      orderId: updated._id.toString(),
      status: updated.status,
      ...(quantity != null ? { quantity, listingStatus } : {}),
    });
    return { order: await this.toOrder(updated, userId) };
  }

  async review(userId: string, orderId: string, rating: number, comment: string) {
    const order = await this.requireOrderParty(userId, orderId);
    if (order.buyerId.toString() !== userId) {
      throw new ForbiddenException('Only the buyer can review this order.');
    }
    if (order.status !== OrderStatus.CONFIRMED && order.status !== OrderStatus.COMPLETED) {
      throw new BadRequestException('You can review a confirmed order.');
    }
    const score = Number(rating);
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      throw new BadRequestException('Rating must be a whole number from 1 to 5.');
    }
    const text = (comment || '').trim().slice(0, 500);
    const existing = await this.reviewModel.findOne({ orderId: order._id }).exec();
    if (existing) throw new BadRequestException('You already reviewed this order.');
    try {
      await this.reviewModel.create({
        orderId: order._id,
        listingId: order.listingId,
        sellerId: order.sellerId,
        buyerId: order.buyerId,
        rating: score,
        comment: text,
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new BadRequestException('You already reviewed this order.');
      }
      throw error;
    }
    const stats = await this.sellerStats(order.sellerId.toString());
    this.broadcastMarket({
      type: 'review',
      listingId: order.listingId.toString(),
      orderId: order._id.toString(),
      sellerId: order.sellerId.toString(),
      sellerRating: stats.sellerRating,
      reviewCount: stats.reviewCount,
    });
    return { message: 'Review saved.', ...stats };
  }

  private async placeOrder(
    userId: string,
    listingId: string,
    quantity: number,
    delivery: CheckoutSnapshot,
  ) {
    const qty = this.purchaseQuantity(quantity);
    const listing = await this.requirePurchasable(userId, listingId, qty);
    const updated = await this.listingModel
      .findOneAndUpdate(
        {
          _id: listing._id,
          status: ListingStatus.AVAILABLE,
          quantity: { $gte: qty },
          sellerId: { $ne: new Types.ObjectId(userId) },
        },
        [
          {
            $set: {
              quantity: { $subtract: ['$quantity', qty] },
              status: {
                $cond: [
                  { $lte: [{ $subtract: ['$quantity', qty] }, 0] },
                  ListingStatus.SOLD,
                  '$status',
                ],
              },
            },
          },
        ],
        { returnDocument: 'after', updatePipeline: true },
      )
      .exec();
    if (!updated) {
      const current = await this.listingModel.findById(listing._id).exec();
      if (current && current.quantity < qty) {
        throw new BadRequestException(`Only ${Math.max(0, current.quantity)} available.`);
      }
      throw new BadRequestException('This listing is no longer available.');
    }
    const order = await this.orderModel.create({
      buyerId: new Types.ObjectId(userId),
      sellerId: updated.sellerId,
      listingId: updated._id,
      title: updated.title,
      imageUrl: updated.images[0] || '',
      unitPrice: updated.price,
      quantity: qty,
      total: updated.price * qty,
      status: OrderStatus.PENDING,
      buyerName: delivery.buyerName,
      phone: delivery.phone,
      address: delivery.address,
      city: delivery.city,
      postalCode: delivery.postalCode,
      paymentMethod: delivery.paymentMethod,
      paymentStatus: delivery.paymentStatus,
      stockHeld: true,
      ...(delivery.paymentMethod === PaymentMethod.ONLINE
        ? { paymentProvider: 'safepay' }
        : {}),
    });
    if (delivery.paymentMethod === PaymentMethod.COD) {
      await this.notify(
        updated.sellerId.toString(),
        userId,
        order._id.toString(),
        `New order received for ${updated.title}.`,
      );
    }
    this.broadcastMarket({
      type: 'order',
      listingId: updated._id.toString(),
      orderId: order._id.toString(),
      quantity: updated.quantity,
      status: updated.status,
    });
    return this.toOrder(order, userId);
  }

  private requireSafepay() {
    if (!this.safepayService) {
      throw new ServiceUnavailableException('SafePay is not configured.');
    }
    return this.safepayService;
  }

  private async requireBuyerOrder(userId: string, orderId: string) {
    const order = await this.requireOrderParty(userId, orderId);
    if (order.buyerId.toString() !== userId) {
      throw new ForbiddenException('You cannot pay this order.');
    }
    return order;
  }

  private async reserveHeldUnit(order: MarketplaceOrderDocument) {
    const reserved = await this.listingModel
      .findOneAndUpdate(
        {
          _id: order.listingId,
          status: ListingStatus.AVAILABLE,
          quantity: { $gte: 1 },
          sellerId: { $ne: order.buyerId },
        },
        [
          {
            $set: {
              quantity: { $subtract: ['$quantity', 1] },
              status: {
                $cond: [
                  { $lte: [{ $subtract: ['$quantity', 1] }, 0] },
                  ListingStatus.SOLD,
                  '$status',
                ],
              },
            },
          },
        ],
        { returnDocument: 'after', updatePipeline: true },
      )
      .exec();
    if (!reserved) throw new BadRequestException('This listing is no longer available.');
    const claimed = await this.orderModel
      .findOneAndUpdate(
        { _id: order._id, paymentMethod: PaymentMethod.ONLINE, stockHeld: false },
        { $set: { stockHeld: true, paymentStatus: PaymentStatus.PENDING } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) {
      await this.listingModel
        .findByIdAndUpdate(order.listingId, { $inc: { quantity: 1 }, $set: { status: ListingStatus.AVAILABLE } })
        .exec();
      throw new BadRequestException('This payment is already in progress.');
    }
    return claimed;
  }

  private async releaseStock(order: MarketplaceOrderDocument) {
    const qty = Math.floor(Number(order.quantity));
    if (!Number.isInteger(qty) || qty < 1) return null;
    const claimed = await this.orderModel
      .findOneAndUpdate(
        { _id: order._id, stockHeld: { $ne: false } },
        { $set: { stockHeld: false } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) return null;
    return this.listingModel
      .findByIdAndUpdate(
        order.listingId,
        { $inc: { quantity: qty }, $set: { status: ListingStatus.AVAILABLE } },
        { returnDocument: 'after' },
      )
      .exec();
  }

  private parseCheckout(details: CheckoutDetails): CheckoutSnapshot {
    const buyerName = (details?.buyerName || '').trim();
    const phone = (details?.phone || '').trim();
    const address = (details?.address || '').trim();
    const city = (details?.city || '').trim();
    const postalCode = (details?.postalCode || '').trim();
    const paymentMethod = details?.paymentMethod;
    if (buyerName.length < 2 || buyerName.length > 80) {
      throw new BadRequestException('Enter the recipient name.');
    }
    if (!/^[0-9+\-\s()]{7,20}$/.test(phone)) {
      throw new BadRequestException('Enter a valid phone number.');
    }
    if (address.length < 5 || address.length > 200) {
      throw new BadRequestException('Enter a complete delivery address.');
    }
    if (city.length < 2 || city.length > 80) {
      throw new BadRequestException('Enter a city.');
    }
    if (postalCode.length > 12) {
      throw new BadRequestException('Enter a valid postal code.');
    }
    if (paymentMethod !== PaymentMethod.ONLINE && paymentMethod !== PaymentMethod.COD) {
      throw new BadRequestException('Choose a payment method.');
    }
    return {
      buyerName,
      phone,
      address,
      city,
      postalCode,
      paymentMethod,
      paymentStatus:
        paymentMethod === PaymentMethod.COD
          ? PaymentStatus.PAY_ON_DELIVERY
          : PaymentStatus.PENDING,
    };
  }

  private purchaseQuantity(quantity: number) {
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      throw new BadRequestException('Enter a valid quantity.');
    }
    if (qty !== 1) {
      throw new BadRequestException('Checkout is for 1 item.');
    }
    return qty;
  }

  private async recordUniqueView(listingId: Types.ObjectId, viewerId: string) {
    try {
      await this.viewModel.create({
        listingId,
        viewerId: new Types.ObjectId(viewerId),
      });
    } catch (error) {
      if (isDuplicateKey(error)) return null;
      throw error;
    }
    const updated = await this.listingModel
      .findByIdAndUpdate(listingId, { $inc: { viewCount: 1 } }, { returnDocument: 'after' })
      .exec();
    return updated?.viewCount ?? null;
  }

  private async requirePurchasable(userId: string, listingId: string, quantity: number) {
    const listing = await this.findListing(listingId);
    if (!listing || listing.status !== ListingStatus.AVAILABLE) {
      throw new BadRequestException('This listing is not available.');
    }
    if (listing.sellerId.toString() === userId) {
      throw new BadRequestException('You cannot buy your own listing.');
    }
    const qty = this.purchaseQuantity(quantity);
    if (qty > listing.quantity) {
      throw new BadRequestException(`Only ${listing.quantity} available.`);
    }
    return listing;
  }

  private async requireOwner(userId: string, id: string) {
    const doc = await this.findListing(id);
    if (!doc) throw new NotFoundException('Listing not found.');
    if (doc.sellerId.toString() !== userId) {
      throw new ForbiddenException('You can only change your own listing.');
    }
    return doc;
  }

  private async requireOrderParty(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order.');
    const doc = await this.orderModel.findById(id).exec();
    if (!doc) throw new NotFoundException('Order not found.');
    if (doc.buyerId.toString() !== userId && doc.sellerId.toString() !== userId) {
      throw new ForbiddenException('You cannot view this order.');
    }
    return doc;
  }

  private async findListing(id: string) {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.listingModel.findById(id).exec();
  }

  private parseInput(input: ListingInput, creating: boolean) {
    const title = (input.title || '').trim();
    const description = (input.description || '').trim();
    const category = (input.category || '').trim();
    const condition = (input.condition || '').trim();
    const location = (input.location || '').trim();
    const price = Number(input.price);
    const quantity = Math.floor(Number(input.quantity ?? 1));
    const status = ((input.status || (creating ? 'available' : '')) as string).trim();
    if (title.length < 3 || title.length > 80) {
      throw new BadRequestException('Title must be 3 to 80 characters.');
    }
    if (description.length < 10 || description.length > 2000) {
      throw new BadRequestException('Description must be 10 to 2000 characters.');
    }
    if (!MARKETPLACE_CATEGORIES.includes(category as (typeof MARKETPLACE_CATEGORIES)[number])) {
      throw new BadRequestException('Choose a valid category.');
    }
    if (!CONDITIONS.has(condition)) {
      throw new BadRequestException('Choose a valid condition.');
    }
    if (!location || location.length > 80) {
      throw new BadRequestException('Add a city or location.');
    }
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000_000) {
      throw new BadRequestException('Enter a valid price in PKR.');
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      throw new BadRequestException('Quantity must be from 1 to 999.');
    }
    if (status && !Object.values(ListingStatus).includes(status as ListingStatus)) {
      throw new BadRequestException('Choose a valid listing status.');
    }
    return {
      title,
      description,
      price,
      category,
      subcategory: (input.subcategory || '').trim().slice(0, 40),
      condition: condition as ListingCondition,
      location,
      quantity,
      specifications: parseSpecs(input.specifications),
      ...(status ? { status: status as ListingStatus } : {}),
    };
  }

  private orderImages(
    plan: string | string[] | undefined,
    current: string[],
    uploaded: string[],
  ) {
    let tokens: string[] = [];
    if (Array.isArray(plan)) tokens = plan.map(String);
    else if (typeof plan === 'string' && plan.trim()) {
      try {
        const parsed = JSON.parse(plan);
        if (Array.isArray(parsed)) tokens = parsed.map(String);
      } catch {
        tokens = [];
      }
    }
    if (!tokens.length) return [...current, ...uploaded].slice(0, MAX_IMAGES);
    const allowed = new Set(current);
    const fresh = [...uploaded];
    const images: string[] = [];
    for (const token of tokens) {
      if (token === 'new') {
        const url = fresh.shift();
        if (url) images.push(url);
      } else if (allowed.has(token)) {
        images.push(token);
      }
      if (images.length >= MAX_IMAGES) break;
    }
    return images;
  }

  private async saveImages(files: Express.Multer.File[]) {
    const list = (files || []).slice(0, MAX_IMAGES);
    if (!list.length) return [];
    const saved = await this.mediaService.saveUploads(list, {
      allowImages: true,
      allowVideo: false,
    });
    return saved.map((file) => file.url);
  }

  private async sellerStats(sellerId: string) {
    const rows = await this.reviewModel
      .aggregate<{ avg: number; count: number }>([
        { $match: { sellerId: new Types.ObjectId(sellerId) } },
        { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      ])
      .exec();
    return {
      sellerRating: rows[0] ? Math.round(rows[0].avg * 10) / 10 : 0,
      reviewCount: rows[0]?.count || 0,
    };
  }

  private async toAd(doc: ListingDocument, viewerId?: string) {
    const seller = await this.usersService.findById(doc.sellerId.toString());
    const stats = await this.sellerStats(doc.sellerId.toString());
    const reviews = await this.reviewModel
      .find({ listingId: doc._id })
      .sort({ createdAt: -1 })
      .limit(8)
      .exec();
    return {
      externalId: doc._id.toString(),
      source: 'local',
      title: doc.title,
      description: doc.description,
      price: doc.price,
      currency: 'PKR',
      category: doc.category,
      subcategory: doc.subcategory || '',
      condition: doc.condition,
      location: doc.location,
      specifications: doc.specifications || {},
      quantity: doc.quantity,
      status: doc.status,
      images: doc.images,
      imageUrl: doc.images[0] || '',
      viewCount: doc.viewCount,
      sellerId: doc.sellerId.toString(),
      sellerName: seller?.fullName || 'Seller',
      sellerAvatar: seller?.profilePicture || '',
      sellerRating: stats.sellerRating,
      reviewCount: stats.reviewCount,
      reviews: await Promise.all(
        reviews.map(async (review) => {
          const buyer = await this.usersService.findById(review.buyerId.toString());
          return {
            id: review._id.toString(),
            rating: review.rating,
            comment: review.comment,
            buyerName: buyer?.fullName || 'Buyer',
            createdAt: review.createdAt,
          };
        }),
      ),
      externalUrl: '',
      tags: [],
      createdAt: doc.createdAt,
      isOwner: viewerId ? doc.sellerId.toString() === viewerId : false,
    };
  }

  private async toOrder(doc: MarketplaceOrderDocument, viewerId: string) {
    const review = await this.reviewModel.findOne({ orderId: doc._id }).exec();
    const buyer = await this.usersService.findById(doc.buyerId.toString());
    const confirmed = doc.status === OrderStatus.CONFIRMED || doc.status === OrderStatus.COMPLETED;
    return {
      id: doc._id.toString(),
      listingId: doc.listingId.toString(),
      title: doc.title,
      imageUrl: doc.imageUrl,
      unitPrice: doc.unitPrice,
      quantity: doc.quantity,
      total: doc.total,
      status: doc.status,
      buyerName: doc.buyerName || '',
      phone: doc.phone || '',
      address: doc.address || '',
      city: doc.city || '',
      postalCode: doc.postalCode || '',
      paymentMethod: doc.paymentMethod || PaymentMethod.COD,
      paymentStatus: doc.paymentStatus || PaymentStatus.PENDING,
      paymentProvider:
        doc.paymentMethod !== PaymentMethod.ONLINE
          ? ''
          : doc.paymentProvider || (doc.txnRefNo ? 'jazzcash' : 'safepay'),
      deliveryEstimate: confirmed ? '3–5 days' : '',
      buyerPicture: buyer?.profilePicture || '',
      buyerId: doc.buyerId.toString(),
      sellerId: doc.sellerId.toString(),
      role: doc.buyerId.toString() === viewerId ? 'buyer' : 'seller',
      reviewed: Boolean(review),
      createdAt: doc.createdAt,
    };
  }

  private emitToSeller(sellerId: string, payload: Record<string, unknown>) {
    try {
      this.notificationsGateway.emitToUsers([sellerId], 'marketplace:update', payload);
    } catch {
      // A missed live update must not fail the saved view.
    }
  }

  private broadcastListing(listing: { externalId: string }) {
    this.broadcastMarket({
      type: 'listing',
      listingId: listing.externalId,
      ad: { ...listing, isOwner: false },
    });
  }

  private broadcastMarket(payload: Record<string, unknown>) {
    try {
      this.notificationsGateway.emitToOnlineUsers('marketplace:update', payload);
    } catch {
      // A missed live update must not fail the saved marketplace change.
    }
  }

  private async notify(recipientId: string, actorId: string, orderId: string, message: string) {
    if (recipientId === actorId) return;
    await this.notificationsService.createNotification({
      recipientId,
      actorId,
      type: NotificationType.ORDER,
      referenceId: orderId,
      message,
    });
  }
}

function parseSpecs(raw: ListingInput['specifications']) {
  let source: Record<string, unknown> = {};
  if (typeof raw === 'string' && raw.trim()) {
    try {
      source = JSON.parse(raw);
    } catch {
      throw new BadRequestException('Specifications must be valid details.');
    }
  } else if (raw && typeof raw === 'object') {
    source = raw;
  }
  const entries = Object.entries(source).slice(0, 20);
  const specs: Record<string, string> = {};
  for (const [key, value] of entries) {
    const name = key.trim().slice(0, 40);
    const text = String(value ?? '').trim().slice(0, 120);
    if (!name || !text) continue;
    specs[name] = text;
  }
  return specs;
}

type CheckoutSnapshot = {
  buyerName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
};

export type CheckoutDetails = {
  buyerName?: string;
  phone?: string;
  address?: string;
  city?: string;
  postalCode?: string;
  paymentMethod?: string;
};

function isDuplicateKey(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sortAds(ads: CatalogAd[], sort?: string) {
  const copy = [...ads];
  if (sort === 'price_asc') {
    return copy.sort((a, b) => Number(a.price) - Number(b.price));
  }
  if (sort === 'price_desc') {
    return copy.sort((a, b) => Number(b.price) - Number(a.price));
  }
  return copy.sort(
    (a, b) => new Date(String(b.createdAt || 0)).getTime() - new Date(String(a.createdAt || 0)).getTime(),
  );
}
