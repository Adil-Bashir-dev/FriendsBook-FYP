import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AppShell from '../components/layout/AppShell';
import {
  clearMarketplaceMessage,
  clearSelectedAd,
  loadAdDetail,
  loadMarketplaceAds,
  loadTrending,
  setMarketplaceFilters,
  setMarketplacePage,
} from '../features/marketplace/marketplaceSlice';

const CITY_OPTIONS = [
  '',
  'Lahore',
  'Karachi',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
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
  const { accessToken } = useSelector((state) => state.auth);
  const {
    ads,
    categories,
    trending,
    selectedAd,
    status,
    detailStatus,
    error,
    message,
    page,
    total,
    hasMore,
    fromCache,
    widened,
    personalization,
    disclaimer,
    filters,
  } = useSelector((state) => state.marketplace);

  const [searchDraft, setSearchDraft] = useState(filters.q || '');
  const [showLocationPicker, setShowLocationPicker] = useState(false);

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
    }
  }, [accessToken, navigate]);

  useEffect(() => {
    if (!accessToken) return;
    dispatch(clearMarketplaceMessage());
    dispatch(loadTrending());
  }, [accessToken, dispatch]);

  useEffect(() => {
    if (!accessToken) return;
    dispatch(loadMarketplaceAds());
  }, [
    accessToken,
    dispatch,
    filters.category,
    filters.location,
    filters.q,
    page,
  ]);

  if (!accessToken) return null;

  const onSearch = (event) => {
    event.preventDefault();
    dispatch(setMarketplaceFilters({ q: searchDraft.trim() }));
  };

  const openDetail = async (externalId) => {
    const result = await dispatch(loadAdDetail(externalId));
    if (loadAdDetail.rejected.match(result)) {
      // error already in slice
    }
  };

  const openExternal = () => {
    if (!selectedAd?.externalUrl) return;
    window.open(selectedAd.externalUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <AppShell title="Marketplace">
      <div className="space-y-4">
        {error ? <Alert type="error" message={error} /> : null}
        {message ? <Alert type="info" message={message} /> : null}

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
                    {city || 'Use profile / demo default'}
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
            {fromCache ? 'Serving cached listings. ' : ''}
            {widened ? 'Showing widened results. ' : ''}
            Personalized with{' '}
            {personalization?.locationSource || 'demo_default'} location
            {personalization?.interests?.length
              ? ` · interests: ${personalization.interests.join(', ')}`
              : ''}
            .
          </p>
        </div>

        {trending.length > 0 ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Trending
            </h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {trending.map((item) => (
                <button
                  key={item.category}
                  type="button"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50"
                  onClick={() =>
                    dispatch(
                      setMarketplaceFilters({
                        category: item.category,
                        q: '',
                      }),
                    )
                  }
                >
                  <span className="font-medium text-slate-900">
                    {item.category}
                  </span>
                  <span className="ml-2 text-slate-500">
                    {item.adCount} ads · {item.trendPercent}%
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <section className="space-y-3">
          {status === 'loading' ? (
            <p className="text-sm text-slate-500">Loading marketplace ads…</p>
          ) : null}
          {status !== 'loading' && ads.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              No ads to show right now.
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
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
                  className="h-36 w-full object-cover bg-slate-100"
                />
                <div className="space-y-1 p-3">
                  <p className="font-semibold text-slate-900">{ad.title}</p>
                  <p className="text-sm font-medium text-slate-700">
                    {formatPrice(ad)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {ad.location} · {ad.category}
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
                <img
                  src={selectedAd.imageUrl}
                  alt=""
                  className="h-48 w-full rounded-lg object-cover bg-slate-100"
                />
                <p className="text-lg font-semibold text-slate-900">
                  {formatPrice(selectedAd)}
                </p>
                <p className="text-sm text-slate-700">{selectedAd.description}</p>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-slate-500">Location</dt>
                    <dd className="font-medium">{selectedAd.location}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Category</dt>
                    <dd className="font-medium">{selectedAd.category}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Seller</dt>
                    <dd className="font-medium">{selectedAd.sellerName}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Rating</dt>
                    <dd className="font-medium">
                      {selectedAd.sellerRating
                        ? `${selectedAd.sellerRating} ★`
                        : '—'}
                    </dd>
                  </div>
                </dl>
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {disclaimer ||
                    'You are leaving FriendsBook. Purchases and payments happen on the external marketplace platform.'}
                </p>
                <button
                  type="button"
                  onClick={openExternal}
                  className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white"
                >
                  View on Platform
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}

export default MarketplacePage;
