import { nameInitials } from '../../utils/nameInitials';

const UNSEEN_COLOR = '#25D366';
const SEEN_COLOR = '#d1d5db';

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
    const color = storyIsUnseen(list[index]) ? UNSEEN_COLOR : SEEN_COLOR;
    if (count === 1) return `${color} 0% 100%`;
    const colorEnd = Math.max(start, end - gap);
    return `${color} ${start}% ${colorEnd}%, #ffffff ${colorEnd}% ${end}%`;
  });
  return `conic-gradient(${stops.join(', ')})`;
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
  children,
}) {
  const orderedRings = withOwnRingFirst(rings, currentUserId);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">
          Stories
        </h2>
        <button
          type="button"
          className="cursor-pointer rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
          onClick={onAddStory}
        >
          Add Story
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading stories…</p>
      ) : null}

      {!loading && orderedRings.length === 0 ? (
        <p className="text-sm text-slate-500">No stories to show</p>
      ) : null}

      {!loading && orderedRings.length > 0 ? (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {orderedRings.map((ring) => {
            const isOwn = ring.authorId === currentUserId;
            const stories = ring.stories || [];
            const label = isOwn
              ? 'Your story'
              : ring.author?.fullName?.split(' ')[0] || 'User';
            return (
              <button
                key={ring.authorId}
                type="button"
                className="flex w-16 shrink-0 cursor-pointer flex-col items-center gap-1"
                onClick={() => onOpenRing(ring)}
              >
                <span className="relative block h-14 w-14 shrink-0">
                  <span
                    className="absolute inset-0 rounded-full"
                    style={{ background: storyRingBackground(stories) }}
                  />
                  <span className="absolute inset-[4px] flex items-center justify-center rounded-full bg-white text-sm font-semibold text-slate-900">
                    {nameInitials(ring.author?.fullName) || '?'}
                  </span>
                </span>
                <span className="w-full truncate text-center text-[11px] text-slate-600">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {children}
    </section>
  );
}

export default StoriesBar;
