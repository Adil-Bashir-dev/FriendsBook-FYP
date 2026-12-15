import { useEffect, useRef } from 'react';
import { CircleCheck, LoaderCircle, UserPlus } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { loadFeed, loadMoreFeed } from '../../features/feed/feedSlice';

/** Bottom of the home feed: loads the next page when reached, or says that nothing is left. */
function FeedEnd() {
  const dispatch = useDispatch();
  const markerRef = useRef(null);
  const { status, moreStatus, nextCursor, exhausted } = useSelector((state) => state.feed);
  const failed = status === 'failed' || moreStatus === 'failed';

  // Observing again after every page also covers pages too short to push the marker off screen.
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || !nextCursor || failed) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) dispatch(loadMoreFeed(nextCursor));
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, [nextCursor, failed, dispatch]);

  if (failed) {
    return (
      <div className="rounded-2xl bg-white/90 p-6 text-center ring-1 ring-slate-200">
        <p className="text-sm text-slate-600">We could not load more posts.</p>
        <button
          type="button"
          className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          onClick={() => dispatch(nextCursor ? loadMoreFeed(nextCursor) : loadFeed())}
        >
          Try again
        </button>
      </div>
    );
  }

  if (status === 'succeeded' && exhausted) {
    return (
      <section className="rounded-2xl bg-white/90 p-8 text-center ring-1 ring-slate-200">
        <CircleCheck className="mx-auto h-9 w-9 text-emerald-700" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-semibold text-slate-900">You&apos;re all caught up!</h2>
        <p className="mt-1 text-sm text-slate-600">
          You have seen every post and reel available to you right now.
        </p>
        <Link
          to="/friends"
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Make More Friends
        </Link>
      </section>
    );
  }

  return (
    <div ref={markerRef} className="flex min-h-8 items-center justify-center" aria-live="polite">
      {moreStatus === 'loading' ? (
        <span className="inline-flex items-center gap-2 text-sm text-slate-500">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading more…
        </span>
      ) : null}
    </div>
  );
}

export default FeedEnd;
