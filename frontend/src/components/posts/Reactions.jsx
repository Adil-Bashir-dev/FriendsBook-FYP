import { SmilePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { REACTIONS, reactionById } from '../../constants/reactions';

/** The three reactions side by side. Choosing the selected one again takes it back. */
export function ReactionChoices({ selected, disabled, onPick }) {
  return (
    <div role="group" aria-label="Choose a reaction" className="flex justify-center gap-1">
      {REACTIONS.map(({ id, emoji, label }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          aria-pressed={selected === id}
          title={selected === id ? `Remove ${label}` : label}
          disabled={disabled}
          className={`flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none transition-transform hover:-translate-y-1 hover:scale-110 disabled:opacity-60 motion-reduce:transition-none ${
            selected === id
              ? 'bg-[color-mix(in_srgb,var(--fb-accent)_22%,var(--fb-surface))] ring-2 ring-[var(--fb-accent)]'
              : ''
          }`}
          onClick={() => onPick(selected === id ? null : id)}
        >
          <span aria-hidden="true">{emoji}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The viewer's own reaction, which opens the picker, and next to it the reactions the post has
 * with their total, which opens the list of people. Nobody can react to their own post.
 *
 * `pending` is the reaction being saved (null while removing one, undefined when idle). It is
 * shown straight away and falls back by itself if saving fails.
 */
export function ReactionBar({ post, canReact, pending, onReact, onShowPeople }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const saved = reactionById(post.viewerReaction);
  const mine = pending === undefined ? saved : reactionById(pending);
  const counts = REACTIONS.map((reaction) => ({
    ...reaction,
    count:
      (post[reaction.field]?.length ?? 0) -
      (saved?.id === reaction.id ? 1 : 0) +
      (mine?.id === reaction.id ? 1 : 0),
  }));
  const total = counts.reduce((sum, { count }) => sum + count, 0);

  return (
    <div className="inline-flex items-center gap-3">
      {canReact ? (
        <div ref={rootRef} className="relative">
          <button
            ref={buttonRef}
            type="button"
            aria-label={mine ? `Your reaction: ${mine.label}. Change or remove it` : 'React'}
            aria-expanded={open}
            className={`-m-1.5 inline-flex items-center gap-1.5 rounded-full p-1.5 hover:text-slate-900 ${
              mine ? 'font-semibold text-[var(--fb-accent)]' : ''
            }`}
            onClick={() => setOpen((value) => !value)}
          >
            {mine ? (
              <span
                aria-hidden="true"
                className={`text-lg leading-5 ${pending === undefined ? '' : 'fb-heart-pop'}`}
              >
                {mine.emoji}
              </span>
            ) : (
              <SmilePlus className="h-5 w-5" aria-hidden="true" />
            )}
            {mine ? mine.label : 'React'}
          </button>
          {open ? (
            <div
              data-reaction-picker
              className="absolute bottom-full left-0 mb-3 rounded-full bg-white p-1.5 shadow-lg ring-1 ring-slate-200"
            >
              <ReactionChoices
                selected={mine?.id}
                disabled={pending !== undefined}
                onPick={(reaction) => {
                  setOpen(false);
                  buttonRef.current?.focus();
                  onReact(reaction);
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        aria-label={`${total} reactions, see who reacted`}
        className="-m-1.5 inline-flex items-center gap-1.5 p-1.5 hover:text-slate-900"
        onClick={onShowPeople}
      >
        {total > 0 ? (
          <span aria-hidden="true" className="inline-flex gap-0.5 text-base leading-5">
            {counts
              .filter(({ count }) => count > 0)
              .map(({ id, emoji }) => (
                <span key={id}>{emoji}</span>
              ))}
          </span>
        ) : canReact ? null : (
          <SmilePlus className="h-5 w-5" aria-hidden="true" />
        )}
        {total}
      </button>
    </div>
  );
}
