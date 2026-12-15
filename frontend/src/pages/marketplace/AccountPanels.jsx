import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, Pencil, RotateCcw, Trash2, X } from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import { tokensRefreshed } from '../../features/auth/authSlice';
import { withFreshToken } from '../../features/marketplace/freshToken';
import { authApi, marketplaceApi } from '../../services/api';
import ProfileImage from '../../components/ProfileImage';
import { nameInitials } from '../../utils/nameInitials';

function money(value) {
  return `PKR ${Number(value || 0).toLocaleString()}`;
}

function paymentLabel(order) {
  if (order.paymentMethod === 'cod' || order.paymentStatus === 'pay_on_delivery') return 'Cash on delivery';
  const provider = order.paymentProvider === 'jazzcash' ? 'JazzCash' : 'SafePay';
  if (order.paymentStatus === 'paid') return `${provider} · paid`;
  if (order.paymentStatus === 'failed') return `${provider} · not completed`;
  if (order.paymentStatus === 'cancelled') return 'Payment cancelled';
  return `${provider} · awaiting payment`;
}

async function openSafepay(orderId, accessToken) {
  const result = await marketplaceApi.startSafepay(orderId, accessToken);
  if (result?.url) {
    window.location.assign(result.url);
    return true;
  }
  return false;
}

function orderWhen(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString();
}

function addressLine(order) {
  return [order.address, order.city, order.postalCode].filter(Boolean).join(', ');
}

function OrderCard({ order, accessToken, onChange }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const act = async (work) => {
    setBusy(true);
    setError('');
    try {
      const nextToken = await work();
      await onChange(typeof nextToken === 'string' ? nextToken : undefined);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async () => {
    const body = { rating: Number(rating), comment };
    try {
      await marketplaceApi.reviewOrder(order.id, body, accessToken);
      return undefined;
    } catch (err) {
      if (err.status !== 401) throw err;
      const refreshToken = localStorage.getItem('fb_refresh_token');
      if (!refreshToken) throw err;
      const tokens = await authApi.refresh({ refreshToken });
      dispatch(tokensRefreshed({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      }));
      await marketplaceApi.reviewOrder(order.id, body, tokens.accessToken);
      return tokens.accessToken;
    }
  };

  const confirmed = order.status === 'confirmed' || order.status === 'completed';
  const placedAt = orderWhen(order.createdAt);
  const otherId = order.role === 'buyer' ? order.sellerId : order.buyerId;

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
      {order.role === 'buyer' && confirmed ? (
        <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-base font-semibold text-emerald-700">Thank You! Your Order Has Been Confirmed 🎉</p>
          <p className="mt-1 text-slate-700">Your order has been confirmed and is expected to reach you within 3–5 days.</p>
        </div>
      ) : null}
      {order.role === 'buyer' && order.status === 'pending' && order.paymentMethod === 'online' && order.paymentStatus !== 'paid' ? (
        <p className="mb-3 text-slate-600">
          Payment is not verified yet. The seller is notified only after SafePay confirms the payment.
          {' '}Prefer cash? Cancel this order, then check out again with Cash on Delivery.
        </p>
      ) : null}
      {order.role === 'buyer' && order.status === 'pending' && order.paymentMethod !== 'online' ? (
        <p className="mb-3 text-slate-600">Waiting for the seller to confirm this order.</p>
      ) : null}
      {order.role === 'buyer' && order.status === 'pending' && order.paymentMethod === 'online' && order.paymentStatus === 'paid' ? (
        <p className="mb-3 text-slate-600">Payment verified. Waiting for the seller to confirm this order.</p>
      ) : null}
      <div className="flex gap-3">
        {order.imageUrl ? <img src={order.imageUrl} alt="" className="h-16 w-16 rounded-lg object-cover" /> : null}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900">{order.title}</p>
          <p>{money(order.total)} · qty {order.quantity}</p>
          <p className="capitalize text-slate-500">Status: {order.status}</p>
        </div>
      </div>
      <dl className="mt-3 space-y-1 text-slate-700">
        <div className="flex justify-between gap-3"><dt>Payment</dt><dd>{paymentLabel(order)}</dd></div>
        {order.role === 'seller' ? (
          <div className="flex items-center justify-between gap-3">
            <dt>Buyer</dt>
            <dd className="flex items-center gap-2">
              <ProfileImage src={order.buyerPicture} className="h-6 w-6 rounded-full object-cover">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-700">{nameInitials(order.buyerName || 'Buyer')}</span>
              </ProfileImage>
              <span>{order.buyerName || 'Buyer'}</span>
            </dd>
          </div>
        ) : null}
        {order.phone ? <div className="flex justify-between gap-3"><dt>Contact</dt><dd>{order.phone}</dd></div> : null}
        {addressLine(order) ? <div className="flex justify-between gap-3"><dt>Delivery</dt><dd className="text-right">{addressLine(order)}</dd></div> : null}
        {placedAt ? <div className="flex justify-between gap-3"><dt>Placed</dt><dd>{placedAt}</dd></div> : null}
        {confirmed && order.deliveryEstimate ? (
          <div className="flex justify-between gap-3"><dt>Arrival</dt><dd>Within {order.deliveryEstimate}</dd></div>
        ) : null}
      </dl>
      {error ? <p className="mt-2 text-rose-600">{error}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {order.role === 'seller' && order.status === 'pending' && (order.paymentMethod !== 'online' || order.paymentStatus === 'paid') ? (
          <button type="button" disabled={busy} className="rounded-full bg-slate-900 px-3 py-1.5 font-medium text-white disabled:opacity-60" onClick={() => act(() => marketplaceApi.updateOrder(order.id, 'confirmed', accessToken))}>Confirm Order</button>
        ) : null}
        {order.role === 'buyer' && order.paymentMethod === 'online' && order.status === 'pending' && order.paymentStatus !== 'paid' ? (
          <button
            type="button"
            disabled={busy}
            className="rounded-full bg-slate-900 px-3 py-1.5 font-medium text-white disabled:opacity-60"
            onClick={() => act(async () => {
              await openSafepay(order.id, accessToken);
            })}
          >
            {busy ? 'Opening SafePay…' : 'Pay with SafePay'}
          </button>
        ) : null}
        {order.role === 'seller' && order.status === 'confirmed' ? (
          <button type="button" disabled={busy} className="rounded-full border px-3 py-1.5" onClick={() => act(() => marketplaceApi.updateOrder(order.id, 'cancelled', accessToken))}>Cancel</button>
        ) : null}
        {order.role === 'seller' && order.status === 'pending' ? (
          <button type="button" disabled={busy} className="rounded-full border px-3 py-1.5" onClick={() => act(() => marketplaceApi.updateOrder(order.id, 'cancelled', accessToken))}>Cancel</button>
        ) : null}
        {order.role === 'buyer' && order.status === 'pending' ? (
          <button type="button" disabled={busy} className="rounded-full border px-3 py-1.5" onClick={() => act(() => marketplaceApi.updateOrder(order.id, 'cancelled', accessToken))}>Cancel order</button>
        ) : null}
        <button
          type="button"
          className="rounded-full border px-3 py-1.5"
          onClick={() => navigate(`/messages?friend=${otherId}`)}
        >
          {order.role === 'seller' ? 'Message Buyer' : 'Message'}
        </button>
      </div>
      {order.role === 'buyer' && confirmed && !order.reviewed ? (
        <form
          className="mt-2 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            act(() => submitReview());
          }}
        >
          <select className="rounded-lg border px-2 py-1" value={rating} onChange={(e) => setRating(e.target.value)}>
            {[5, 4, 3, 2, 1].map((score) => (
              <option key={score} value={score}>{score} stars</option>
            ))}
          </select>
          <input className="w-full rounded-lg border px-2 py-1" placeholder="Short review" value={comment} onChange={(e) => setComment(e.target.value)} />
          <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-1.5 text-white">Submit review</button>
        </form>
      ) : null}
      {order.reviewed ? <p className="mt-2 text-xs text-slate-500">Review submitted.</p> : null}
    </article>
  );
}

function AccountPanels({ accessToken, panel, focusOrderId, onEdit, onClose, live, syncTick, user }) {
  const dispatch = useDispatch();
  const refreshToken = useSelector((state) => state.auth.refreshToken);
  const [listings, setListings] = useState([]);
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);
  const [sales, setSales] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [receipt, setReceipt] = useState(null);
  const [form, setForm] = useState({
    buyerName: '',
    phone: '',
    address: '',
    city: '',
    postalCode: '',
    paymentMethod: 'cod',
  });

  const load = async (token) => {
    const authToken = token || accessToken;
    setLoading(true);
    setError('');
    try {
      // Live updates reload this panel at any time, even after the access token has expired.
      await withFreshToken(async (token) => {
        if (panel === 'listings') {
          const data = await marketplaceApi.myListings(token);
          setListings(data.listings || []);
        } else if (panel === 'cart') {
          const data = await marketplaceApi.cart(token);
          setCart(data.items || []);
        } else if (panel === 'orders' || panel === 'sales') {
          const [bought, sold] = await Promise.all([
            marketplaceApi.myOrders(token),
            marketplaceApi.mySales(token),
          ]);
          setOrders(bought.orders || []);
          setSales(sold.orders || []);
        }
      }, { accessToken: authToken, refreshToken, dispatch });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [panel, accessToken]);

  useEffect(() => {
    setForm((current) => ({
      ...current,
      buyerName: current.buyerName || user?.fullName || '',
      city: current.city || user?.location || '',
    }));
  }, [user]);

  useEffect(() => {
    setCheckoutOpen(false);
    setReceipt(null);
    setSubmitting(false);
  }, [panel]);

  useEffect(() => {
    if (!live || live.type !== 'view' || panel !== 'listings') return;
    setListings((current) =>
      current.map((item) =>
        item.externalId === live.listingId ? { ...item, viewCount: live.viewCount } : item,
      ),
    );
  }, [live, panel]);

  useEffect(() => {
    if (!syncTick) return;
    load();
  }, [syncTick]);

  const rows = panel === 'orders' ? orders : sales;

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold capitalize text-slate-900">
          {panel === 'listings' ? 'My listings' : panel === 'cart' ? 'Cart' : panel === 'orders' ? 'My orders' : 'My sales'}
        </h2>
        <button type="button" className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100" onClick={onClose}>
          <X className="h-4 w-4" />
          Close
        </button>
      </div>
      {error ? (
        <div className="space-y-2">
          <p className="text-sm text-rose-600">{error}</p>
          <button type="button" className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-600 transition hover:bg-slate-100" onClick={() => load()}>
            <RotateCcw className="h-4 w-4" />
            Try again
          </button>
        </div>
      ) : null}
      {notice ? <p className="text-sm text-emerald-700">{notice}</p> : null}
      {receipt?.orders?.length ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
          <p className="font-semibold text-slate-900">Order submitted</p>
          <p className="mt-1 text-slate-600">The seller has your order. You will be notified after they confirm it.</p>
          {receipt.orders.map((order) => (
            <div key={order.id} className="mt-2 space-y-1">
              <p>Order ID: {order.id}</p>
              <p>{order.title} · qty {order.quantity}</p>
              <p>Total: {money(order.total)}</p>
              <p>{paymentLabel(order)}</p>
              <p>{addressLine(order)}</p>
            </div>
          ))}
        </div>
      ) : null}
      {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}

      {panel === 'listings' && !loading && !error && listings.length === 0 ? (
        <p className="text-sm text-slate-500">You have no listings yet.</p>
      ) : null}
      {panel === 'listings'
        ? listings.map((listing) => (
            <article key={listing.externalId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-semibold">{listing.title}</p>
                <p className="capitalize text-slate-500">{listing.status} · qty {listing.quantity} · {listing.viewCount || 0} views · {money(listing.price)}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-600 transition hover:bg-slate-100"
                  onClick={() =>
                    setConfirm({
                      message: `Edit ${listing.title}?`,
                      action: () => onEdit(listing),
                    })
                  }
                >
                  <Pencil className="h-4 w-4" />
                  Edit
                </button>
                {listing.status !== 'sold' ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700 transition hover:bg-slate-100"
                    onClick={() =>
                      setConfirm({
                        message: `Mark ${listing.title} as sold?`,
                        action: async () => {
                          await marketplaceApi.markSold(listing.externalId, accessToken);
                          load();
                        },
                      })
                    }
                  >
                    <BadgeCheck className="h-4 w-4" />
                    Sold
                  </button>
                ) : null}
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1.5 text-sm font-medium text-rose-600 transition hover:bg-slate-100"
                  onClick={() =>
                    setConfirm({
                      message: `Delete ${listing.title}?`,
                      action: async () => {
                        await marketplaceApi.deleteListing(listing.externalId, accessToken);
                        load();
                      },
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </button>
              </div>
            </article>
          ))
        : null}

      {panel === 'cart' && !loading && !error && cart.length === 0 ? <p className="text-sm text-slate-500">Your cart is empty.</p> : null}
      {panel === 'cart'
        ? cart.map((item) => (
            <article key={item.listing.externalId} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-semibold">{item.listing.title}</p>
                <p>{money(item.listing.price)} · qty {item.quantity} · {item.listing.quantity} in stock</p>
              </div>
              <button type="button" className="rounded-lg border px-2 py-1" onClick={async () => { await marketplaceApi.removeFromCart(item.listing.externalId, accessToken); load(); }}>Remove</button>
            </article>
          ))
        : null}
      {panel === 'cart' && cart.length > 0 && !checkoutOpen ? (
        <button
          type="button"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          onClick={() => {
            setError('');
            setCheckoutOpen(true);
          }}
        >
          Checkout
        </button>
      ) : null}
      {panel === 'cart' && checkoutOpen ? (
        <form
          className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm"
          onSubmit={async (event) => {
            event.preventDefault();
            if (submitLock.current) return;
            submitLock.current = true;
            setSubmitting(true);
            setError('');
            try {
              const result = await marketplaceApi.checkout({
                buyerName: form.buyerName.trim(),
                phone: form.phone.trim(),
                address: form.address.trim(),
                city: form.city.trim(),
                postalCode: form.postalCode.trim() || undefined,
                paymentMethod: form.paymentMethod,
              }, accessToken);
              const online = (result.orders || []).find((order) => order.paymentMethod === 'online' && order.paymentStatus === 'pending');
              if (online) {
                try {
                  if (await openSafepay(online.id, accessToken)) return;
                } catch (payErr) {
                  // The order exists and its item is held; the buyer can retry from My orders.
                  setCheckoutOpen(false);
                  await load();
                  setError(`${payErr.message} Your order is saved in My orders, where you can retry the payment or cancel it.`);
                  return;
                }
              }
              setReceipt(result);
              setCheckoutOpen(false);
              await load();
            } catch (err) {
              setError(err.message);
            } finally {
              submitLock.current = false;
              setSubmitting(false);
            }
          }}
        >
          <p className="font-semibold text-slate-900">Delivery and payment</p>
          <label className="block">
            <span className="text-slate-600">Name</span>
            <input required minLength={2} maxLength={80} value={form.buyerName} onChange={(event) => setForm({ ...form, buyerName: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block">
            <span className="text-slate-600">Phone</span>
            <input required minLength={7} maxLength={20} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block">
            <span className="text-slate-600">Address</span>
            <textarea required minLength={5} maxLength={200} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block">
            <span className="text-slate-600">City</span>
            <input required minLength={2} maxLength={80} value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block">
            <span className="text-slate-600">Postal code</span>
            <input maxLength={12} value={form.postalCode} onChange={(event) => setForm({ ...form, postalCode: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <fieldset className="space-y-1">
            <legend className="text-slate-600">Payment method</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="paymentMethod" checked={form.paymentMethod === 'online'} onChange={() => setForm({ ...form, paymentMethod: 'online' })} />
              Pay Online (SafePay)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="paymentMethod" checked={form.paymentMethod === 'cod'} onChange={() => setForm({ ...form, paymentMethod: 'cod' })} />
              Cash on Delivery
            </label>
          </fieldset>
          <p className="text-slate-500">
            {form.paymentMethod === 'online'
              ? 'You will pay securely on SafePay. The order total is calculated by FriendsBook, not your browser, and a smaller payment is not accepted. The seller is notified only after SafePay verifies your payment.'
              : 'You will pay when the product arrives. No online payment is started.'}
          </p>
          <div className="flex gap-2">
            <button type="submit" disabled={submitting} className="rounded-lg bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-60">
              {submitting
                ? form.paymentMethod === 'online' ? 'Opening SafePay…' : 'Placing order…'
                : form.paymentMethod === 'online' ? 'Continue to SafePay' : 'Place order'}
            </button>
            <button
              type="button"
              className="rounded-lg border px-4 py-2"
              onClick={() => setCheckoutOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {(panel === 'orders' || panel === 'sales') && !loading && !error && rows.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing here yet.</p>
      ) : null}
      {(panel === 'orders' || panel === 'sales')
        ? rows.map((order) => (
            <div key={order.id} className={focusOrderId === order.id ? 'rounded-xl ring-2 ring-slate-900' : ''}>
              <OrderCard order={order} accessToken={accessToken} onChange={load} />
            </div>
          ))
        : null}
      <ConfirmDialog
        message={confirm?.message}
        onCancel={() => setConfirm(null)}
        onOk={() => {
          const action = confirm?.action;
          setConfirm(null);
          Promise.resolve(action?.()).catch((err) => setError(err.message || 'Could not update this listing.'));
        }}
      />
    </section>
  );
}

export default AccountPanels;
