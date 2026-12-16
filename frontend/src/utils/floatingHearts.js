import { reactionById } from '../constants/reactions';

const HEARTS = 32;
const MAX_BURSTS = 3;
const COLORS = ['#f43f5e', '#ff2d55', '#ec4899', '#fb7185', '#d946ef', '#ff5e7e'];
const HEART_PATH =
  'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';

const between = (min, max) => min + Math.random() * (max - min);

/**
 * Floats a reaction up the whole screen: hearts for love, otherwise its emoji. They sit above the page but never take a click,
 * and remove themselves. Nothing plays for people who prefer less motion.
 */
export function floatReaction(reaction) {
  const emoji = reaction === 'love' ? null : reactionById(reaction)?.emoji;
  if (reaction !== 'love' && !emoji) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Many likes at once must not slow the page down.
  if (document.querySelectorAll('.fb-hearts').length >= MAX_BURSTS) return;

  const layer = document.createElement('div');
  layer.className = 'fb-hearts';
  layer.setAttribute('aria-hidden', 'true');
  let longest = 0;
  for (let i = 0; i < HEARTS; i += 1) {
    const duration = between(2200, 3800);
    const delay = between(0, 900);
    longest = Math.max(longest, duration + delay);
    const size = between(18, 54);
    const heart = document.createElement('span');
    // One heart per slice of the width, so they cover the screen evenly.
    heart.style.left = `${((i + Math.random()) / HEARTS) * 100}%`;
    heart.style.animationDuration = `${duration}ms`;
    heart.style.animationDelay = `${delay}ms`;
    heart.style.setProperty('--sway', `${between(-70, 70)}px`);
    heart.style.setProperty('--tilt', `${between(-30, 30)}deg`);
    if (emoji) {
      heart.textContent = emoji;
      heart.style.fontSize = `${size}px`;
      layer.append(heart);
      continue;
    }
    heart.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${
      COLORS[i % COLORS.length]
    }"><path d="${HEART_PATH}"/></svg>`;
    layer.append(heart);
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), longest + 100);
}

/** Reels have a single heart. */
export const floatHearts = () => floatReaction('love');
