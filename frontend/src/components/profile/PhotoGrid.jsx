import { Images, MessageCircle, SmilePlus } from 'lucide-react';
import { mediaSrc } from '../../utils/mediaSrc';

/** Image posts as square tiles. Choosing one shows the whole post. */
function PhotoGrid({ posts, accessToken, onOpen }) {
  return (
    <ul className="grid grid-cols-3 gap-1 sm:gap-2">
      {posts.map((post) => (
        <li key={post.id}>
          <button
            type="button"
            aria-label={post.content ? `Open post: ${post.content.slice(0, 60)}` : 'Open photo post'}
            className="group relative block aspect-square w-full overflow-hidden rounded-lg bg-slate-100"
            onClick={() => onOpen(post.id)}
          >
            <img
              src={mediaSrc(post.mediaUrls?.[0], post.author, accessToken)}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
            {post.mediaUrls?.length > 1 ? (
              <span className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-white">
                <Images className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            ) : null}
            <span
              aria-hidden="true"
              className="absolute inset-0 hidden items-center justify-center gap-4 bg-black/50 text-sm font-semibold text-white group-hover:flex group-focus-visible:flex"
            >
              <span className="inline-flex items-center gap-1">
                <SmilePlus className="h-4 w-4" />
                {post.reactionCount ?? 0}
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="h-4 w-4" />
                {post.commentCount ?? 0}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default PhotoGrid;
