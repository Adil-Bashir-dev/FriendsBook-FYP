import { MoreVertical, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { openAuthorStory } from '../../features/stories/storiesSlice';
import { StoryAvatarRing } from '../stories/StoriesBar';
import { mediaSrc } from '../../utils/mediaSrc';
import ProfileImage from '../ProfileImage';
import { nameInitials } from '../../utils/nameInitials';
import { formatTimestamp } from '../../utils/time';
import ReelActions from './ReelActions';

function PersonFace({ user, name }) {
  return (
    <ProfileImage
      src={user?.profilePicture}
      className="h-9 w-9 rounded-full object-cover"
    >
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
        {nameInitials(name)}
      </span>
    </ProfileImage>
  );
}

function ReelCard({ reel, currentUserId, onDelete }) {
  const dispatch = useDispatch();
  const accessToken = useSelector((state) => state.auth.accessToken);
  const navigate = useNavigate();
  const avatarClickRef = useRef(false);
  const menuRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const isOwner = reel?.authorId === currentUserId;

  async function onAuthorAvatar(authorId) {
    if (!authorId || avatarClickRef.current) return;
    avatarClickRef.current = true;
    try {
      const result = await dispatch(openAuthorStory(authorId));
      if (openAuthorStory.fulfilled.match(result) && result.payload?.opened) return;
      navigate(`/users/${authorId}#posts`);
    } finally {
      avatarClickRef.current = false;
    }
  }

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (event) => {
      if (menuRef.current?.contains(event.target)) return;
      setMenuOpen(false);
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', close);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', close);
    };
  }, [menuOpen]);

  if (!reel) return null;

  return (
    <article className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200">
      <div className="relative z-20 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="shrink-0 rounded-full"
            aria-label={`${reel.author?.fullName || 'User'} profile photo`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onAuthorAvatar(reel.authorId);
            }}
          >
            <StoryAvatarRing authorId={reel.authorId}>
              <PersonFace user={reel.author} name={reel.author?.fullName} />
            </StoryAvatarRing>
          </button>
          <Link
            to={`/users/${reel.authorId}#posts`}
            className="font-semibold text-slate-900"
            onClick={(event) => event.stopPropagation()}
          >
            {reel.author?.fullName || 'User'}
          </Link>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-xs text-slate-500">{formatTimestamp(reel.createdAt)}</span>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Post actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="rounded-full p-1 text-slate-600 hover:bg-slate-100"
              onClick={(event) => {
                event.stopPropagation();
                setMenuOpen((open) => !open);
              }}
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {menuOpen && isOwner ? (
              <div
                role="menu"
                className="absolute right-0 top-8 z-30 w-36 overflow-hidden rounded-xl bg-white py-1 text-sm shadow-lg ring-1 ring-slate-200"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-rose-700 hover:bg-slate-50"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete?.(reel.id);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {reel.caption ? (
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{reel.caption}</p>
      ) : null}
      <video
        className="mt-3 block max-h-96 w-full rounded-lg bg-black"
        src={mediaSrc(reel.videoUrl, reel.author, accessToken)}
        controls
        playsInline
        preload="metadata"
      />
      <ReelActions reel={reel} />
    </article>
  );
}

export default ReelCard;
