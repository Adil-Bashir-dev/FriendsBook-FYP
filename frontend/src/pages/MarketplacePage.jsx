import { useEffect, useRef, useState } from 'react';
import { Store } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import ProfileImage from '../components/ProfileImage';
import AppShell from '../components/layout/AppShell';
import {
  clearMarketplaceMessage,
  clearSelectedAd,
  loadAdDetail,
  loadMarketplaceAds,
  setMarketplaceFilters,
  setMarketplacePage,
} from '../features/marketplace/marketplaceSlice';
import { marketplaceApi } from '../services/api';
import AccountPanels from './marketplace/AccountPanels';
import ListingEditor from './marketplace/ListingEditor';

const CITY_OPTIONS = [
  '',
  'Lahore',
  'Karachi',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Abbottabad',
];

function formatPrice(ad) {
  if (ad?.price == null) return '—';
  try {
    return `${ad.currency || 'PKR'} ${Number(ad.price).toLocaleString()}`;
  } catch {
    return `${ad.currency || 'PKR'} ${ad.price}`;
  }
}

function MarketplacePage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const {
    ads,
    categories,
    selectedAd,
    status,
    detailStatus,
    error,
    message,
    page,
    total,
    hasMore,
    widened,
    personalization,
    disclaimer,
    filters,
    live,
  } = useSelector((state) => state.marketplace);

  const [searchDraft, setSearchDraft] = useState(filters.q || '');
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [panel, setPanel] = useState('');
  const [editing, setEditing] = useState(null);
  const [showEditor, setShowEditor] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [imageIndex, setImageIndex] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const focusOrderId = searchParams.get('order') || '';
  const paymentFlag = searchParams.get('payment') || '';
  // Failed/cancelled SafePay returns show once, briefly, and are dropped from the URL.
  const [paymentToast, setPaymentToast] = useState('');
  const [syncTick, setSyncTick] = useState(0);
  const selectedRef = useRef(null);
  const liveRef = useRef(live);
  selectedRef.current = selectedAd;
  liveRef.current = live;

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
    }
  }, [accessToken, navigate]);

  useEffect(() => {
    if (!accessToken) return;
    dispatch(clearMarketplaceMessage());
  }, [accessToken, dispatch]);

  useEffect(() => {
    if (!accessToken || !['paid', 'failed', 'cancelled', 'pending'].includes(paymentFlag)) return;
    setPanel('orders');
  }, [accessToken, paymentFlag]);

  useEffect(() => {
    if (paymentFlag !== 'failed' && paymentFlag !== 'cancelled') return;
    setPaymentToast(paymentFlag);
    const next = new URLSearchParams(searchParams);
    next.delete('payment');
    setSearchParams(next, { replace: true });
  }, [paymentFlag]);

  useEffect(() => {
    if (!paymentToast) return undefined;
    const timer = setTimeout(() => setPaymentToast(''), 4000);
    return () => clearTimeout(timer);
  }, [paymentToast]);

  useEffect(() => {
    if (!accessToken || !focusOrderId) return;
    marketplaceApi.getOrder(focusOrderId, accessToken).then((data) => {
      setPanel(data.order?.role === 'seller' ? 'sales' : 'orders');
    }).catch(() => setPanel('orders'));
  }, [accessToken, focusOrderId]);

  useEffect(() => {
    if (!accessToken) return;
    dispatch(loadMarketplaceAds());
  }, [
    accessToken,
    dispatch,
    filters.category,
    filters.location,
    filters.q,
    filters.sort,
    page,
  ]);

  useEffect(() => {
    const event = liveRef.current;
    if (!accessToken || !event?.at || event.type === 'view') return;
    if (event.type !== 'listing') dispatch(loadMarketplaceAds({ silent: true }));
    const openId = selectedRef.current?.externalId;
    if (event.type === 'listing_removed' && openId && openId === event.listingId) {
      dispatch(clearSelectedAd());
    } else if (openId && (!event.listingId || openId === event.listingId)) {
      dispatch(loadAdDetail(openId));
    }
    setSyncTick((value) => value + 1);
  }, [live?.at, accessToken, dispatch]);

  if (!accessToken) return null;

  const onSearch = (event) => {
    event.preventDefault();
    dispatch(setMarketplaceFilters({ q: searchDraft.trim() }));
  };

  const openDetail = async (externalId) => {
    setImageIndex(0);
    setActionError('');
    await dispatch(loadAdDetail(externalId));
  };

  const saveListing = async (payload) => {
    setSaving(true);
    setFormError('');
    setNotice('');
    try {
      await marketplaceApi.saveListing({ ...payload, accessToken });
      setShowEditor(false);
      setEditing(null);
      setNotice(payload.listing.id ? 'Listing updated.' : 'Listing published.');
      setPanel('listings');
      dispatch(loadMarketplaceAds());
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const addToCart = async (ad) => {
    setActionError('');
    setNotice('');
    if (Number(ad?.quantity) < 1) {
      setActionError('This listing is no longer available.');
      return;
    }
    try {
      await marketplaceApi.addToCart({ listingId: ad.externalId, quantity: 1 }, accessToken);
      dispatch(clearSelectedAd());
      setNotice('Added to cart.');
      setPanel('cart');
    } catch (err) {
      setActionError(err.message);
    }
  };

  const gallery = selectedAd?.images?.length ? selectedAd.images : selectedAd?.imageUrl ? [selectedAd.imageUrl] : [];

  return (
    <AppShell title="Marketplace">
      <div className="space-y-4">
        {error ? <Alert type="error" message={error} /> : null}
        {message ? <Alert type="info" message={message} /> : null}
        {notice ? <Alert type="info" message={notice} /> : null}
        {paymentFlag === 'paid' ? <Alert type="info" message="Payment successful. SafePay confirmed your payment and the seller has been notified. Your order is now marked Paid in My orders." /> : null}
        {paymentToast === 'failed' ? <Alert type="error" message="SafePay payment was not completed. You were not charged for this attempt and the seller was not notified. You can try again from My orders." /> : null}
        {paymentToast === 'cancelled' ? <Alert type="error" message="You left SafePay before paying. Nothing was charged. You can pay again from My orders, or cancel that order and check out again with Cash on Delivery." /> : null}
        {paymentFlag === 'pending' ? <Alert type="info" message="SafePay is still confirming your payment. My orders will update to Paid as soon as it is verified." /> : null}
        {actionError ? <Alert type="error" message={actionError} /> : null}

        <section className="overflow-hidden rounded-2xl bg-white/90 ring-1 ring-slate-200">
          <div className="bg-[linear-gradient(135deg,color-mix(in_srgb,var(--fb-accent)_18%,var(--fb-surface)),color-mix(in_srgb,var(--fb-glow)_10%,var(--fb-surface)))] px-4 py-4 sm:px-5">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[color:var(--fb-accent)] text-[color:var(--fb-on-accent)] shadow-[0_10px_24px_color-mix(in_srgb,var(--fb-accent)_35%,transparent)]">
                <Store className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-lg font-semibold tracking-tight text-slate-900">Marketplace</h2>
                <p className="mt-0.5 text-xs leading-5 text-slate-500">
                  Browse listings, your cart, and your orders.
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap gap-3">
          {[
            {
              title: 'Seller',
              items: [
                ['sell', 'Sell'],
                ['listings', 'My listings'],
                ['sales', 'My sales'],
              ],
            },
            {
              title: 'Buyer',
              items: [
                ['cart', 'Cart'],
                ['orders', 'My orders'],
              ],
            },
          ].map((group) => (
            <div key={group.title} className="rounded-xl border border-slate-200 bg-white p-2">
              <p className="px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {group.title}
              </p>
              <div className="flex flex-wrap gap-2">
                {group.items.map(([key, label]) => {
                  const activeSection = showEditor ? (editing ? 'listings' : 'sell') : panel;
                  const active = activeSection === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      className={`rounded-lg px-3 py-2 text-sm font-medium ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-300 bg-white text-slate-800'
                      }`}
                      onClick={() => {
                        setNotice('');
                        setFormError('');
                        if (key === 'sell') {
                          if (showEditor && !editing) {
                            setShowEditor(false);
                            return;
                          }
                          setEditing(null);
                          setShowEditor(true);
                          setPanel('');
                          return;
                        }
                        setShowEditor(false);
                        setEditing(null);
                        setPanel((current) => (current === key ? '' : key));
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {showEditor ? (
          <ListingEditor
            initial={editing}
            busy={saving}
            error={formError}
            onCancel={() => {
              setShowEditor(false);
              setEditing(null);
            }}
            onSubmit={saveListing}
          />
        ) : null}

        {panel ? (
          <AccountPanels
            accessToken={accessToken}
            panel={panel}
            focusOrderId={focusOrderId}
            live={live}
            syncTick={syncTick}
            user={user}
            onClose={() => setPanel('')}
            onEdit={(listing) => {
              setEditing(listing);
              setShowEditor(true);
              setPanel('');
            }}
          />
        ) : null}

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <form onSubmit={onSearch} className="flex flex-wrap gap-2">
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search ads by keyword"
              className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
            >
              Search
            </button>
            <select
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              value={filters.sort || 'newest'}
              onChange={(e) => dispatch(setMarketplaceFilters({ sort: e.target.value }))}
            >
              <option value="newest">Newest</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              onClick={() => setShowLocationPicker((v) => !v)}
            >
              Location: {filters.location || personalization?.location || 'Auto'}
            </button>
            {filters.q ? (
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                onClick={() => {
                  setSearchDraft('');
                  dispatch(setMarketplaceFilters({ q: '' }));
                }}
              >
                Clear search
              </button>
            ) : null}
          </form>

          {showLocationPicker ? (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="mb-2 text-xs text-slate-500">
                Location filter is session-only and is not saved to your profile.
              </p>
              <div className="flex flex-wrap gap-2">
                {CITY_OPTIONS.map((city) => (
                  <button
                    key={city || 'auto'}
                    type="button"
                    className={`rounded-lg px-3 py-1.5 text-sm ${
                      filters.location === city
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-300 bg-white text-slate-700'
                    }`}
                    onClick={() => {
                      dispatch(setMarketplaceFilters({ location: city }));
                      setShowLocationPicker(false);
                    }}
                  >
                    {city || 'My location'}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={`rounded-full px-3 py-1 text-sm ${
                !filters.category
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-300 text-slate-700'
              }`}
              onClick={() => dispatch(setMarketplaceFilters({ category: '' }))}
            >
              All
            </button>
            {(categories.length
              ? categories
              : [
                  'Electronics',
                  'Vehicles',
                  'Real Estate',
                  'Property',
                  'Fashion',
                  'Home & Garden',
                ]
            ).map((category) => (
              <button
                key={category}
                type="button"
                className={`rounded-full px-3 py-1 text-sm ${
                  filters.category === category
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-300 text-slate-700'
                }`}
                onClick={() =>
                  dispatch(setMarketplaceFilters({ category }))
                }
              >
                {category}
              </button>
            ))}
          </div>

          <p className="mt-3 text-xs text-slate-500">
            {widened ? 'Showing widened results. ' : ''}
            {personalization?.location
              ? `Showing ads for ${personalization.location}`
              : 'Showing ads for you'}
            {personalization?.interestsSource === 'profile' && personalization.interests?.length
              ? ` · based on your interests: ${personalization.interests.join(', ')}`
              : ''}
            .
          </p>
        </div>

        <section className="space-y-3">
          {status === 'loading' ? (
            <p className="text-sm text-slate-500">Loading marketplace ads…</p>
          ) : null}
          {status !== 'loading' && ads.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              No ads to show right now.
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ads.map((ad) => (
              <button
                key={ad.externalId}
                type="button"
                onClick={() => openDetail(ad.externalId)}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm transition hover:border-slate-400"
              >
                <img
                  src={ad.imageUrl}
                  alt=""
                  className="h-40 w-full object-cover bg-slate-100"
                />
                <div className="space-y-1 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900">{ad.title}</p>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                      {ad.source === 'local' ? 'FriendsBook' : 'Sample'}
                    </span>
                  </div>
                  <p className="text-base font-semibold text-slate-900">
                    {formatPrice(ad)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {ad.location} · {ad.category}
                    {ad.condition ? ` · ${ad.condition}` : ''}
                    {ad.source === 'local' ? ` · ${ad.quantity} in stock` : ''}
                  </p>
                </div>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={page <= 1 || status === 'loading'}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40"
              onClick={() => dispatch(setMarketplacePage(page - 1))}
            >
              Previous
            </button>
            <p className="text-xs text-slate-500">
              Page {page} · {total} ads
            </p>
            <button
              type="button"
              disabled={!hasMore || status === 'loading'}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40"
              onClick={() => dispatch(setMarketplacePage(page + 1))}
            >
              Next
            </button>
          </div>
        </section>
      </div>

      {selectedAd || detailStatus === 'loading' ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-bold text-slate-900">
                {selectedAd?.title || 'Loading…'}
              </h2>
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                onClick={() => dispatch(clearSelectedAd())}
              >
                Close
              </button>
            </div>

            {detailStatus === 'loading' && !selectedAd ? (
              <p className="mt-4 text-sm text-slate-500">Loading ad details…</p>
            ) : null}

            {selectedAd ? (
              <div className="mt-4 space-y-3">
                {gallery.length ? (
                  <div>
                    <img
                      src={gallery[Math.min(imageIndex, gallery.length - 1)]}
                      alt=""
                      className="h-56 w-full rounded-lg object-cover bg-slate-100"
                    />
                    {gallery.length > 1 ? (
                      <div className="mt-2 flex gap-2 overflow-x-auto">
                        {gallery.map((url, index) => (
                          <button key={url} type="button" onClick={() => setImageIndex(index)}>
                            <img src={url} alt="" className={`h-14 w-14 rounded-md object-cover ${index === imageIndex ? 'ring-2 ring-slate-900' : ''}`} />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <p className="text-2xl font-bold text-slate-900">{formatPrice(selectedAd)}</p>
                <p className="text-sm text-slate-700">{selectedAd.description}</p>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-slate-500">Location</dt>
                    <dd className="font-medium">{selectedAd.location}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Category</dt>
                    <dd className="font-medium">{selectedAd.category}{selectedAd.subcategory ? ` · ${selectedAd.subcategory}` : ''}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Condition</dt>
                    <dd className="font-medium">{selectedAd.condition || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Availability</dt>
                    <dd className="font-medium capitalize">
                      {selectedAd.source === 'local'
                        ? `${selectedAd.quantity} in stock`
                        : selectedAd.status || 'listed'}
                    </dd>
                  </div>
                </dl>
                {selectedAd.specifications && Object.keys(selectedAd.specifications).length ? (
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Specifications</h3>
                    <dl className="mt-1 grid grid-cols-2 gap-2 text-sm">
                      {Object.entries(selectedAd.specifications).map(([key, value]) => (
                        <div key={key}>
                          <dt className="text-slate-500">{key}</dt>
                          <dd className="font-medium">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : null}
                <div className="flex items-center gap-3">
                  <ProfileImage src={selectedAd.sellerAvatar} className="h-10 w-10 rounded-full object-cover">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold">
                      {(selectedAd.sellerName || 'S').slice(0, 1)}
                    </div>
                  </ProfileImage>
                  <div>
                    <p className="font-medium text-slate-900">{selectedAd.sellerName}</p>
                    <p className="text-xs text-slate-500">
                      {selectedAd.sellerRating ? `${selectedAd.sellerRating} ★` : 'No rating yet'}
                      {selectedAd.reviewCount ? ` · ${selectedAd.reviewCount} reviews` : ''}
                    </p>
                  </div>
                </div>
                {selectedAd.reviews?.length ? (
                  <div className="space-y-1 text-sm">
                    {selectedAd.reviews.map((review) => (
                      <p key={review.id} className="text-slate-600">
                        <span className="font-medium text-slate-800">{review.buyerName}</span> · {review.rating} ★ {review.comment}
                      </p>
                    ))}
                  </div>
                ) : null}
                {selectedAd.source === 'local' ? (
                  <div className="space-y-2">
                    {actionError ? <Alert type="error" message={actionError} /> : null}
                    {selectedAd.isOwner ? (
                      <button
                        type="button"
                        className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
                        onClick={() => {
                          setEditing(selectedAd);
                          setShowEditor(true);
                          dispatch(clearSelectedAd());
                        }}
                      >
                        Edit listing
                      </button>
                    ) : (
                      <div className="w-full space-y-2">
                        <p className="text-sm text-slate-700">Quantity: 1</p>
                        <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={selectedAd.status === 'sold' || selectedAd.status === 'draft' || Number(selectedAd.quantity) < 1}
                          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                          onClick={() => addToCart(selectedAd)}
                        >
                          Add to cart
                        </button>
                        <button
                          type="button"
                          className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                          onClick={() => navigate(`/messages?friend=${selectedAd.sellerId}`)}
                        >
                          Contact seller
                        </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      {disclaimer ||
                        'You are leaving FriendsBook. Purchases and payments happen on the external marketplace platform.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedAd?.externalUrl) return;
                        window.open(selectedAd.externalUrl, '_blank', 'noopener,noreferrer');
                      }}
                      className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white"
                    >
                      View on Platform
                    </button>
                  </>
                )}
                {selectedAd.source === 'local' ? (
                  <p className="text-xs text-slate-500">You can message the seller about this product.</p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}

export default MarketplacePage;
