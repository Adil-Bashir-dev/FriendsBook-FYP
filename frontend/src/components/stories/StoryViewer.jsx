import { Eye, Heart, MoreVertical, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  closeStoryViewer,
  deleteStory,
  likeStory,
  loadStoryViewers,
  setViewerIndex,
  viewStory,
} from '../../features/stories/storiesSlice';
import ConfirmDialog from '../ConfirmDialog';
import { nameInitials } from '../../utils/nameInitials';
import { formatTimestamp } from '../../utils/time';

const SEGMENT_MS = 5000;

function storyMediaSrc(url, token) {
  if (!url || !token) return url;
  try {
    const parsed = new URL(url, window.location.origin);
    if (!parsed.searchParams.has('access_token')) {
      parsed.searchParams.set('access_token', token);
    }
    return parsed.toString();
  } catch {
    const join = url.includes('?') ? '&' : '?';
    return `${url}${join}access_token=${encodeURIComponent(token)}`;
  }
}

function StoryViewer() {
  const dispatch = useDispatch();
  const { user, accessToken } = useSelector((state) => state.auth);
  const { viewer, viewersList, deleteStatus } = useSelector(
    (state) => state.stories,
  );
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [likeError, setLikeError] = useState('');
  const timerRef = useRef(null);
  const videoRef = useRef(null);
  const elapsedRef = useRef(0);
  const storyTimerIdRef = useRef(null);
  const holdRef = useRef({ started: 0, held: false });

  const ring = viewer?.ring;
  const index = viewer?.index ?? 0;
  const stories = ring?.stories || [];
  const current = stories[index];
  const isOwner = ring?.authorId === user?.id;
  const isVideo = current?.mediaType === 'video';
  const isText = current?.mediaType === 'text';

  useEffect(() => {
    elapsedRef.current = 0;
    storyTimerIdRef.current = null;
    setProgress(0);
    setPaused(false);
    setDeleteError('');
    setLikeError('');
    setMenuOpen(false);
    setViewersOpen(false);
  }, [current?.id]);

  useEffect(() => {
    if (!deleteError && !likeError) return undefined;
    const timer = window.setTimeout(() => {
      setDeleteError('');
      setLikeError('');
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [deleteError, likeError]);

  useEffect(() => {
    if (!current?.id) return undefined;
    dispatch(viewStory(current.id));
    return undefined;
  }, [current?.id, dispatch]);

  useEffect(() => {
    if (!current || isVideo) return undefined;
    if (storyTimerIdRef.current !== current.id) {
      storyTimerIdRef.current = current.id;
      elapsedRef.current = 0;
      setProgress(0);
    }
    if (paused || menuOpen || viewersOpen) return undefined;
    const startedAt = Date.now() - elapsedRef.current;
    timerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      elapsedRef.current = elapsed;
      const pct = Math.min(100, (elapsed / SEGMENT_MS) * 100);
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
    return () => {
      elapsedRef.current = Math.min(SEGMENT_MS, Date.now() - startedAt);
      window.clearInterval(timerRef.current);
    };
  }, [current?.id, paused, menuOpen, viewersOpen, isVideo, index, stories.length, dispatch]);

  useEffect(() => {
    if (!isVideo || !current?.id) return undefined;
    setMuted(false);
    setProgress(0);
    const video = videoRef.current;
    if (!video) return undefined;
    video.muted = false;
    const onTime = () => {
      if (!video.duration) return;
      setProgress(Math.min(100, (video.currentTime / video.duration) * 100));
    };
    const onEnd = () => {
      if (index < stories.length - 1) dispatch(setViewerIndex(index + 1));
      else dispatch(closeStoryViewer());
    };
    video.addEventListener('timeupdate', onTime);
    video.addEventListener('ended', onEnd);
    video.play().catch(() => {});
    return () => {
      video.removeEventListener('timeupdate', onTime);
      video.removeEventListener('ended', onEnd);
      video.pause();
    };
  }, [current?.id, isVideo, index, stories.length, dispatch]);

  useEffect(() => {
    if (!isVideo) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;
    if (paused || menuOpen || viewersOpen) {
      video.pause();
      return undefined;
    }
    video.play().catch(() => {});
    return undefined;
  }, [paused, menuOpen, viewersOpen, isVideo, current?.id]);

  if (!viewer || !current) return null;

  const goNext = () => {
    if (index < stories.length - 1) dispatch(setViewerIndex(index + 1));
    else dispatch(closeStoryViewer());
  };
  const goPrev = () => {
    if (index > 0) dispatch(setViewerIndex(index - 1));
  };
  const onDelete = async (event) => {
    event.stopPropagation();
    setMenuOpen(false);
    if (!current?.id || deleteStatus === 'loading') return;
    const storyId = current.id;
    setConfirm({
      message: 'Delete this story?',
      action: async () => {
        setDeleteError('');
        const result = await dispatch(deleteStory(storyId));
        if (deleteStory.rejected.match(result)) {
          setDeleteError(result.payload || 'Failed to delete story');
        }
      },
    });
  };
  const toggleMute = (event) => {
    event.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
    setMenuOpen(false);
  };
  const onLike = (event) => {
    event.stopPropagation();
    if (!current?.id || current.likedByMe) return;
    setLikeError('');
    dispatch(likeStory(current.id)).then((result) => {
      if (likeStory.rejected.match(result)) {
        setLikeError(result.payload || 'Could not like this story');
      }
    });
  };
  const toggleViewers = (event) => {
    event.stopPropagation();
    if (viewersOpen) {
      setViewersOpen(false);
      return;
    }
    setViewersOpen(true);
    if (!viewersList) dispatch(loadStoryViewers(current.id));
  };
  const pauseForHold = () => {
    setPaused(true);
  };
  const resumeFromHold = () => {
    setPaused(false);
  };
  const onHoldStart = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    holdRef.current = { started: Date.now(), held: false };
    pauseForHold();
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onHoldEnd = (event, allowNavigate) => {
    const heldFor = Date.now() - holdRef.current.started;
    const wasHold = heldFor > 220;
    holdRef.current.held = wasHold;
    resumeFromHold();
    if (!allowNavigate || wasHold) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    if (x < bounds.width * 0.35) goPrev();
    else goNext();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3">
      <div className="story-stage relative h-[min(90vh,720px)] w-full max-w-md overflow-hidden rounded-2xl bg-slate-950 text-white shadow-xl">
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
          <div className="flex items-center gap-2">
            {!isOwner ? (
              <button
                type="button"
                aria-label={current.likedByMe ? 'Liked' : 'Like story'}
                aria-pressed={!!current.likedByMe}
                disabled={!!current.likedByMe}
                className="rounded-full bg-white/15 p-1.5 disabled:opacity-100"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={onLike}
              >
                <Heart
                  className={`h-4 w-4 ${
                    current.likedByMe ? 'fill-rose-500 text-rose-500' : ''
                  }`}
                />
              </button>
            ) : null}
          <div className="relative">
            <button
              type="button"
              aria-label="Story actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="rounded-full bg-white/15 p-1.5"
              onClick={(event) => {
                event.stopPropagation();
                setMenuOpen((open) => !open);
              }}
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 top-9 z-30 w-40 overflow-hidden rounded-xl bg-slate-900/95 py-1 text-sm shadow-xl ring-1 ring-white/15"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-white/10"
                  onClick={(event) => {
                    event.stopPropagation();
                    setMenuOpen(false);
                    dispatch(closeStoryViewer());
                  }}
                >
                  <X className="h-4 w-4" />
                  Close
                </button>
                {isOwner ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-white/10 disabled:opacity-60"
                    disabled={deleteStatus === 'loading'}
                    onClick={onDelete}
                  >
                    <Trash2 className="h-4 w-4" />
                    {deleteStatus === 'loading' ? 'Deleting…' : 'Delete story'}
                  </button>
                ) : null}
                {isVideo ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-white/10"
                    onClick={toggleMute}
                  >
                    {muted ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                    {muted ? 'Unmute' : 'Mute'}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          </div>
        </div>

        {deleteError || likeError ? (
          <p className="absolute inset-x-4 top-16 z-20 rounded bg-rose-600/90 px-3 py-2 text-xs">
            {deleteError || likeError}
          </p>
        ) : null}

        {isText ? (
          <div
            className="flex h-full items-center justify-center px-8"
            style={{ backgroundColor: current.backgroundColor || '#020617' }}
          >
            <p className="text-center text-2xl font-semibold leading-snug text-white">
              {current.caption}
            </p>
          </div>
        ) : isVideo ? (
          <video
            ref={videoRef}
            key={current.id}
            src={storyMediaSrc(current.mediaUrl, accessToken)}
            className="h-full w-full object-contain"
            playsInline
            muted={muted}
            autoPlay
          />
        ) : (
          <img
            src={storyMediaSrc(current.mediaUrl, accessToken)}
            alt=""
            draggable={false}
            className="h-full w-full select-none object-contain"
          />
        )}

        {paused ? (
          <p className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded bg-black/50 px-3 py-1 text-sm">
            Paused
          </p>
        ) : null}

        <div
          role="presentation"
          className="absolute inset-0 z-10 select-none touch-none"
          onPointerDown={onHoldStart}
          onPointerUp={(event) => onHoldEnd(event, true)}
          onPointerCancel={(event) => onHoldEnd(event, false)}
          onContextMenu={(event) => event.preventDefault()}
          onDragStart={(event) => event.preventDefault()}
        />

        {!isText && current.caption ? (
        <div
          className={`pointer-events-none absolute inset-x-0 z-20 bg-gradient-to-t from-black/75 to-transparent px-3 ${
            isOwner ? 'bottom-14 pb-2 pt-8' : 'bottom-0 pb-4 pt-10'
          }`}
        >
          <p className="mx-auto w-full max-w-sm rounded-xl bg-black/60 px-3 py-2 text-center text-sm leading-snug text-white shadow-lg ring-1 ring-white/20 backdrop-blur-md">
            {current.caption}
          </p>
        </div>
        ) : null}

        {isOwner ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center">
            <div className="relative">
              {viewersOpen ? (
                viewersList ? (
                  <ul className="story-viewers-up pointer-events-auto absolute bottom-full left-1/2 mb-2 max-h-36 w-[min(18rem,calc(100vw-3rem))] space-y-1 overflow-y-auto overscroll-contain rounded-xl bg-black p-1.5 text-xs ring-1 ring-white/15 sm:max-h-44">
                    {viewersList.length === 0 ? (
                      <li className="px-2 py-2 text-white/70">No viewers yet</li>
                    ) : (
                      viewersList.map((v) => {
                        const name = v.user?.fullName || 'User';
                        return (
                          <li
                            key={`${v.userId}-${v.viewedAt}`}
                            className="flex items-center gap-2.5 rounded-lg px-2 py-1.5"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15 text-[11px] font-semibold text-white">
                              {v.user?.profilePicture ? (
                                <img
                                  src={v.user.profilePicture}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                nameInitials(name)
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-white">
                                {name}
                              </span>
                              <span className="block text-[11px] text-white/65">
                                {formatTimestamp(v.viewedAt)}
                              </span>
                            </span>
                            {v.liked ? (
                              <Heart
                                className="h-4 w-4 shrink-0 fill-rose-500 text-rose-500"
                                aria-label="Liked this story"
                              />
                            ) : null}
                          </li>
                        );
                      })
                    )}
                  </ul>
                ) : (
                  <p className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 text-xs text-white/70">
                    Loading viewers…
                  </p>
                )
              ) : null}
              <button
                type="button"
                aria-label={viewersOpen ? 'Hide viewers' : 'Show viewers'}
                aria-expanded={viewersOpen}
                className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-sm font-medium text-white ring-1 ring-white/20"
                onClick={toggleViewers}
              >
                <Eye className="h-4 w-4" />
                {current.viewerCount ?? 0}
              </button>
            </div>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        message={confirm?.message}
        onCancel={() => setConfirm(null)}
        onOk={() => {
          const action = confirm?.action;
          setConfirm(null);
          action?.();
        }}
      />
    </div>
  );
}

export default StoryViewer;
