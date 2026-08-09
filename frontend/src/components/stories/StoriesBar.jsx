function StoriesBar({
  rings,
  loading,
  currentUserId,
  onAddStory,
  onOpenRing,
}) {
  return (
    <section className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-200">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-800">Stories</h2>
        <button
          type="button"
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
          onClick={onAddStory}
        >
          Add Story
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading stories…</p>
      ) : null}

      {!loading && rings.length === 0 ? (
        <p className="text-sm text-slate-500">No stories to show</p>
      ) : null}

      {!loading && rings.length > 0 ? (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {rings.map((ring) => {
            const isOwn = ring.authorId === currentUserId;
            const label = isOwn
              ? 'Your story'
              : ring.author?.fullName?.split(' ')[0] || 'User';
            return (
              <button
                key={ring.authorId}
                type="button"
                className="flex w-16 shrink-0 flex-col items-center gap-1"
                onClick={() => onOpenRing(ring)}
              >
                <span
                  className={`flex h-14 w-14 items-center justify-center rounded-full text-sm font-semibold ${
                    ring.hasUnseen
                      ? 'bg-gradient-to-br from-amber-400 to-rose-500 p-[2px] text-slate-900'
                      : 'bg-slate-200 p-[2px] text-slate-700'
                  }`}
                >
                  <span className="flex h-full w-full items-center justify-center rounded-full bg-white">
                    {(ring.author?.fullName || '?').charAt(0).toUpperCase()}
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
    </section>
  );
}

export default StoriesBar;
