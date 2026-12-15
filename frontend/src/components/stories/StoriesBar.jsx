import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useSelector } from 'react-redux';
import ProfileImage from '../ProfileImage';
import { nameInitials } from '../../utils/nameInitials';
import { StorySkeleton } from '../ui/Skeleton';

const SEEN_COLOR = 'var(--fb-muted)';

function storyIsUnseen(story) {
  return story?.viewerHasViewed !== true;
}

function storyRingBackground(stories) {
  const list = stories.length ? stories : [];
  const count = Math.max(list.length, 1);
  const slice = 100 / count;
  const gap = count === 1 ? 0 : 2.2;
  const stops = Array.from({ length: count }, (_, index) => {
    const start = index * slice;
    const end = (index + 1) * slice;
    const unseen = storyIsUnseen(list[index]);
    if (count === 1) {
      return unseen
        ? 'var(--fb-accent), var(--fb-glow), var(--fb-accent-2), var(--fb-accent)'
        : `${SEEN_COLOR} 0% 100%`;
    }
    const colorEnd = Math.max(start, end - gap);
    const color = unseen
      ? `var(--fb-accent) ${start}%, var(--fb-glow) ${(start + colorEnd) / 2}%, var(--fb-accent-2) ${colorEnd}%`
      : `${SEEN_COLOR} ${start}% ${colorEnd}%`;
    return `${color}, var(--fb-surface) ${colorEnd}% ${end}%`;
  });
  return `conic-gradient(${stops.join(', ')})`;
}

function activeStories(stories, now) {
  return (stories || []).filter((story) => {
    if (!story?.expiresAt) return true;
    return new Date(story.expiresAt).getTime() > now;
  });
}

function latestStory(stories) {
  let latest = null;
  let latestTime = -Infinity;
  for (const story of stories) {
    const time = new Date(story?.createdAt || 0).getTime();
    const stamp = Number.isFinite(time) ? time : -Infinity;
    if (!latest || stamp >= latestTime) {
      latest = story;
      latestTime = stamp;
    }
  }
  return latest;
}

function nextStoryExpiry(stories) {
  return stories.reduce((soonest, story) => {
    if (!story?.expiresAt) return soonest;
    const time = new Date(story.expiresAt).getTime();
    if (!Number.isFinite(time)) return soonest;
    return soonest == null || time < soonest ? time : soonest;
  }, null);
}

function storyMediaSrc(url, token) {
  if (!url) return '';
  if (!token) return url;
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

function StoryPreview({ story, accessToken, name }) {
  if (story?.mediaType === 'text') {
    return (
      <span
        className="flex h-full w-full items-center justify-center overflow-hidden px-1"
        style={{ backgroundColor: story.backgroundColor || '#020617' }}
      >
        <span className="line-clamp-4 text-center text-[8px] font-semibold leading-tight text-white">
          {story.caption}
        </span>
      </span>
    );
  }

  const src = storyMediaSrc(story?.mediaUrl, accessToken);
  if (story?.mediaType === 'video' && src) {
    return (
      <video
        key={story.id}
        src={src}
        className="pointer-events-none h-full w-full object-cover"
        muted
        playsInline
        preload="metadata"
        tabIndex={-1}
        onLoadedData={(event) => {
          const video = event.currentTarget;
          if (video.currentTime < 0.05) {
            try {
              video.currentTime = 0.05;
            } catch {
              /* keep the opening frame */
            }
          }
        }}
      />
    );
  }

  if (src) {
    return (
      <img src={src} alt="" draggable={false} className="h-full w-full object-cover" />
    );
  }

  return nameInitials(name) || '?';
}

function StoryCircle({ ring, label, onOpen }) {
  const accessToken = useSelector((state) => state.auth.accessToken);
  const [now, setNow] = useState(() => Date.now());
  const available = activeStories(ring.stories, now);
  const latest = latestStory(available);
  const nextExpiry = nextStoryExpiry(available);

  useEffect(() => {
    if (nextExpiry == null) return undefined;
    const delay = Math.max(0, nextExpiry - Date.now()) + 50;
    const timer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [nextExpiry]);

  if (!latest) return null;

  return (
    <button
      type="button"
      className="flex w-16 shrink-0 cursor-pointer flex-col items-center gap-1"
      onClick={() => onOpen(ring)}
    >
      <span className="relative block h-14 w-14 shrink-0">
        <span
          className="absolute inset-0 rounded-full"
          style={{ background: storyRingBackground(available) }}
        />
        <span className="absolute inset-[4px] flex items-center justify-center overflow-hidden rounded-full bg-white text-sm font-semibold text-slate-900">
          <StoryPreview story={latest} accessToken={accessToken} name={ring.author?.fullName} />
        </span>
      </span>
      <span className="w-full truncate text-center text-[11px] text-slate-600">{label}</span>
    </button>
  );
}

export function StoryAvatarRing({ authorId, children }) {
  const stories = useSelector((state) => {
    if (!authorId) return undefined;
    return state.stories.rings.find((ring) => String(ring.authorId) === String(authorId))
      ?.stories;
  });
  const [now, setNow] = useState(() => Date.now());
  const available = activeStories(stories, now);
  const nextExpiry = nextStoryExpiry(available);

  useEffect(() => {
    if (nextExpiry == null) return undefined;
    const delay = Math.max(0, nextExpiry - Date.now()) + 50;
    const timer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [nextExpiry]);

  if (!available.length) return children;

  return (
    <span className="relative block h-11 w-11 shrink-0">
      <span
        className="absolute inset-0 rounded-full"
        style={{ background: storyRingBackground(available) }}
      />
      <span className="absolute inset-[4px] overflow-hidden rounded-full bg-white">
        {children}
      </span>
    </span>
  );
}

function withOwnRingFirst(rings, currentUserId) {
  if (!currentUserId) return rings;
  const own = [];
  const others = [];
  for (const ring of rings) {
    if (ring.authorId === currentUserId) own.push(ring);
    else others.push(ring);
  }
  return [...own, ...others];
}

function StoriesBar({
  rings,
  loading,
  currentUserId,
  onAddStory,
  onOpenRing,
  modes,
  children,
}) {
  const user = useSelector((state) => state.auth.user);
  const orderedRings = withOwnRingFirst(rings, currentUserId);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-lg font-semibold tracking-tight text-slate-900">
        Stories
      </h2>

      <button
        type="button"
        className="mb-3 flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-left hover:bg-slate-100"
        onClick={onAddStory}
      >
        <span className="relative shrink-0">
          <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-sm font-semibold text-slate-700">
            <ProfileImage src={user?.profilePicture} className="h-full w-full object-cover">
              {nameInitials(user?.fullName) || '+'}
            </ProfileImage>
          </span>
          <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white ring-2 ring-[var(--fb-elevated)]">
            <Plus className="h-3 w-3" />
          </span>
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-900">Add a story</span>
          <span className="block text-xs text-slate-500">
            Share a photo, a video, or a few words
          </span>
        </span>
      </button>

      {modes}

      {children}

      {loading ? <StorySkeleton /> : null}

      {!loading && orderedRings.length > 0 ? (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {orderedRings.map((ring) => {
            const isOwn = ring.authorId === currentUserId;
            const label = isOwn
              ? 'Your story'
              : ring.author?.fullName?.split(' ')[0] || 'User';
            return (
              <StoryCircle
                key={ring.authorId}
                ring={ring}
                label={label}
                onOpen={onOpenRing}
              />
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

export default StoriesBar;
