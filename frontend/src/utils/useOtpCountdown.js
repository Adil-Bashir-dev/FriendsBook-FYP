import { useEffect, useState } from 'react';

const secondsUntil = (deadline) =>
  deadline == null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

/** Whole seconds left until the deadline, updated every second down to 0. Null without a deadline. */
export function useOtpCountdown(deadline) {
  const [, refresh] = useState(0);
  const secondsLeft = secondsUntil(deadline);

  // Always measured against the deadline, so a throttled or sleeping tab catches up by itself.
  useEffect(() => {
    if (!secondsUntil(deadline)) return undefined;
    const timer = window.setInterval(() => {
      refresh((count) => count + 1);
      if (Date.now() >= deadline) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [deadline]);

  return secondsLeft;
}
