import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  closeStoryViewer,
  loadStoryViewers,
  setViewerIndex,
  viewStory,
} from '../../features/stories/storiesSlice';
import { formatTimestamp } from '../../utils/time';

const SEGMENT_MS = 5000;

function StoryViewer() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { viewer, viewersList } = useSelector((state) => state.stories);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const timerRef = useRef(null);

  const ring = viewer?.ring;
  const index = viewer?.index ?? 0;
  const stories = ring?.stories || [];
  const current = stories[index];
  const isOwner = ring?.authorId === user?.id;

  useEffect(() => {
    if (!current?.id) return undefined;
    dispatch(viewStory(current.id));
    return undefined;
  }, [current?.id, dispatch]);

  useEffect(() => {
    if (!current || paused) return undefined;
    setProgress(0);
    const started = Date.now();
    timerRef.current = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - started) / SEGMENT_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(timerRef.current);
        if (index < stories.length - 1) {
          dispatch(setViewerIndex(index + 1));
        } else {
          dispatch(closeStoryViewer());
        }
      }
    }, 50);
    return () => window.clearInterval(timerRef.current);
  }, [current?.id, paused, index, stories.length, dispatch]);

  if (!viewer || !current) return null;

  const goPrev = () => {
    if (index > 0) dispatch(setViewerIndex(index - 1));
  };
  const goNext = () => {
    if (index < stories.length - 1) dispatch(setViewerIndex(index + 1));
    else dispatch(closeStoryViewer());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3">
      <div className="relative h-[min(90vh,720px)] w-full max-w-md overflow-hidden rounded-2xl bg-slate-950 text-white shadow-xl">
        <div className="absolute inset-x-0 top-0 z-20 flex gap-1 px-3 pt-3">
          {stories.map((s, i) => (
            <div key={s.id} className="h-1 flex-1 overflow-hidden rounded bg-white/25">
              <div
                className="h-full bg-white transition-[width] duration-75"
                style={{
                  width:
                    i < index ? '100%' : i === index ? `${progress}%` : '0%',
                }}
              />
            </div>
          ))}
        </div>

        <div className="absolute inset-x-0 top-5 z-20 flex items-center justify-between px-4 pt-3">
          <div>
            <p className="text-sm font-semibold">
              {ring.author?.fullName || 'User'}
            </p>
            <p className="text-xs text-white/70">
              {formatTimestamp(current.createdAt)}
              {current.expiresAt
                ? ` · expires ${new Date(current.expiresAt).toLocaleString()}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            className="rounded-full bg-white/15 px-3 py-1 text-xs"
            onClick={() => dispatch(closeStoryViewer())}
          >
            Close
          </button>
        </div>

        <img
          src={current.mediaUrl}
          alt=""
          className="h-full w-full object-contain"
          onMouseDown={() => setPaused(true)}
          onMouseUp={() => setPaused(false)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
        />

        {paused ? (
          <p className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded bg-black/50 px-3 py-1 text-sm">
            Paused
          </p>
        ) : null}

        <button
          type="button"
          aria-label="Previous story"
          className="absolute inset-y-0 left-0 z-10 w-1/3"
          onClick={goPrev}
        />
        <button
          type="button"
          aria-label="Next story"
          className="absolute inset-y-0 right-0 z-10 w-1/3"
          onClick={goNext}
        />

        {isOwner ? (
          <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/70 to-transparent px-4 pb-4 pt-10">
            <button
              type="button"
              className="text-sm font-medium underline"
              onClick={() => dispatch(loadStoryViewers(current.id))}
            >
              Viewers ({current.viewerCount ?? 0})
            </button>
            {viewersList ? (
              <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-xs">
                {viewersList.length === 0 ? (
                  <li className="text-white/70">No viewers yet</li>
                ) : (
                  viewersList.map((v) => (
                    <li key={`${v.userId}-${v.viewedAt}`}>
                      {v.user?.fullName || 'User'} · {formatTimestamp(v.viewedAt)}
                    </li>
                  ))
                )}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default StoryViewer;
