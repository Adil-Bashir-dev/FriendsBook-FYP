import { useEffect, useRef } from 'react';

/** Only one video plays by itself at a time. */
let playing = null;

/**
 * Plays without sound while most of it is on screen and pauses when it leaves.
 * A video the person paused stays paused, and nothing starts for people who prefer less motion.
 */
function AutoPlayVideo({ src, className }) {
  const ref = useRef(null);
  const pausedByUs = useRef(false);
  const pausedByUser = useRef(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const pause = () => {
      if (video.paused) return;
      pausedByUs.current = true;
      video.pause();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          pause();
          if (playing?.video === video) playing = null;
          return;
        }
        if (pausedByUser.current) return;
        if (playing && playing.video !== video) playing.pause();
        playing = { video, pause };
        // Browsers may refuse; the controls still work.
        video.play()?.catch(() => undefined);
      },
      { threshold: 0.6 },
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      if (playing?.video === video) playing = null;
    };
  }, [src]);

  return (
    <video
      ref={ref}
      className={className}
      src={src}
      controls
      muted
      loop
      playsInline
      preload="metadata"
      onPlay={() => {
        pausedByUser.current = false;
      }}
      onPause={() => {
        pausedByUser.current = !pausedByUs.current;
        pausedByUs.current = false;
      }}
    />
  );
}

export default AutoPlayVideo;
