import { Heart } from 'lucide-react';
import { useState } from 'react';
import { floatHearts } from '../../utils/floatingHearts';

/**
 * Tapping the heart likes, tapping it again takes the like back; the number opens the list of
 * people who liked it. On your own post, which you cannot like, the heart opens the list too.
 */
function LikeButton({ liked, count, pending, canLike, onLike, onUnlike, onShowLikes }) {
  const [wanted, setWanted] = useState(false);
  // Shows the new state while the request is on its way; falls back by itself if it fails.
  const shown = canLike && pending ? wanted : liked;
  const shownCount = Math.max(0, count + (shown === liked ? 0 : shown ? 1 : -1));

  return (
    <span className="inline-flex items-center">
      <button
        type="button"
        aria-label={canLike ? (shown ? 'Unlike' : 'Like') : 'See who liked this'}
        aria-disabled={(canLike && pending) || undefined}
        className="-m-1.5 inline-flex rounded-full p-1.5 hover:text-rose-700"
        onClick={() => {
          if (!canLike) {
            onShowLikes();
            return;
          }
          if (pending) return;
          setWanted(!liked);
          if (liked) onUnlike();
          else {
            floatHearts();
            onLike();
          }
        }}
      >
        <Heart
          aria-hidden="true"
          className={`h-5 w-5 ${shown ? 'fill-rose-500 text-rose-500' : ''} ${
            shown && wanted ? 'fb-heart-pop' : ''
          }`}
        />
      </button>
      <button
        type="button"
        aria-label={`${shownCount} likes, see who liked this`}
        className="-my-1.5 -mr-1.5 py-1.5 pl-3.5 pr-1.5"
        onClick={onShowLikes}
      >
        {shownCount}
      </button>
    </span>
  );
}

export default LikeButton;
