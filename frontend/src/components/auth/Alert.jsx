import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';

// Feedback messages are temporary: each one shows for SHOW_MS, then fades out.
const SHOW_MS = 3500;
const FADE_MS = 300;

const VARIANTS = {
  success: { styles: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: CircleCheck },
  info: { styles: 'bg-sky-50 text-sky-800 ring-sky-200', Icon: Info },
  warning: {
    styles: 'bg-amber-50 text-[var(--fb-warning)] ring-1 ring-[color-mix(in_srgb,var(--fb-warning)_35%,transparent)]',
    Icon: TriangleAlert,
  },
  error: { styles: 'bg-rose-50 text-rose-800 ring-rose-200', Icon: CircleAlert },
};

/** persistent: important notices the user must read (e.g. account suspension) are not auto-hidden. */
function Alert({ type = 'error', message, persistent = false }) {
  const [phase, setPhase] = useState(message ? 'entering' : 'hidden');

  // A new message restarts the timer; unmounting or clearing it cancels the timers.
  useEffect(() => {
    if (!message) {
      setPhase('hidden');
      return undefined;
    }
    setPhase('entering');
    const frame = window.requestAnimationFrame(() => setPhase('shown'));
    if (persistent) return () => window.cancelAnimationFrame(frame);
    const leave = window.setTimeout(() => setPhase('leaving'), SHOW_MS);
    const hide = window.setTimeout(() => setPhase('hidden'), SHOW_MS + FADE_MS);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(leave);
      window.clearTimeout(hide);
    };
  }, [message, persistent]);

  if (!message || phase === 'hidden') return null;

  const { styles, Icon } = VARIANTS[type] || VARIANTS.error;
  const motion =
    phase === 'shown' ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1';

  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`mb-4 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ring-1 transition duration-300 ease-out motion-reduce:transition-none ${styles} ${motion}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export default Alert;
