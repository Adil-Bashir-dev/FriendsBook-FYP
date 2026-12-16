import {
  ChevronLeft,
  ChevronRight,
  SmilePlus,
  MessageCircle,
  MoreVertical,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import {
  loadComments,
  loadPostLikers,
  loadPostSharers,
  reactToPost,
} from '../../features/feed/feedSlice';
import { openAuthorStory } from '../../features/stories/storiesSlice';
import { StoryAvatarRing } from '../stories/StoriesBar';
import EmptyState from '../ui/EmptyState';
import { RowSkeleton } from '../ui/Skeleton';
import AutoPlayVideo from './AutoPlayVideo';
import CommentPreview from './CommentPreview';
import { ReactionBar, ReactionChoices } from './Reactions';
import Alert from '../auth/Alert';
import { reactionById } from '../../constants/reactions';
import { floatReaction } from '../../utils/floatingHearts';
import { mediaSrc } from '../../utils/mediaSrc';
import ProfileImage from '../ProfileImage';
import { nameInitials } from '../../utils/nameInitials';
import { formatTimestamp } from '../../utils/time';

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

const GRID_LIMIT = 4;

/** Two or more photos share one frame; the rest are counted on the last tile. */
function PhotoTiles({ urls, onOpen }) {
  const shown = urls.slice(0, GRID_LIMIT);
  const hidden = urls.length - shown.length;
  return (
    <div
      className={`mt-3 grid grid-cols-2 gap-1 overflow-hidden rounded-xl ${
        shown.length === 2 ? 'h-64 grid-rows-1 sm:h-80' : 'h-80 grid-rows-2 sm:h-96'
      }`}
    >
      {shown.map((url, index) => (
        <button
          key={`${url}-${index}`}
          type="button"
          className={`relative min-h-0 bg-slate-100 ${
            shown.length === 3 && index === 0 ? 'row-span-2' : ''
          }`}
          aria-label={`Open image ${index + 1} of ${urls.length}`}
          onClick={() => onOpen(index)}
        >
          <img src={url} alt="" className="h-full w-full object-cover" />
          {hidden > 0 && index === shown.length - 1 ? (
            <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-2xl font-semibold text-white">
              +{hidden}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

function PostMedia({ urls, mediaType }) {
  const [viewerIndex, setViewerIndex] = useState(null);
  const count = urls.length;
  const open = viewerIndex != null && viewerIndex >= 0 && viewerIndex < count;
  const current = open ? urls[viewerIndex] : '';

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setViewerIndex(null);
      if (event.key === 'ArrowRight' && viewerIndex < count - 1) {
        setViewerIndex(viewerIndex + 1);
      }
      if (event.key === 'ArrowLeft' && viewerIndex > 0) {
        setViewerIndex(viewerIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, viewerIndex, count]);

  const label = mediaType === 'video' ? 'video' : 'image';

  return (
    <>
      {mediaType !== 'video' && count > 1 ? (
        <PhotoTiles urls={urls} onOpen={setViewerIndex} />
      ) : (
      <div className="mt-3 grid gap-2">
        {mediaType === 'video' && count === 1 ? (
          <AutoPlayVideo
            className="block max-h-96 w-full rounded-lg bg-black"
            src={urls[0]}
          />
        ) : (
          urls.map((url, index) =>
            mediaType === 'video' ? (
              <button
                key={`${url}-${index}`}
                type="button"
                className="block w-full"
                aria-label={`Open video ${index + 1}`}
                onClick={() => setViewerIndex(index)}
              >
                <video
                  className="pointer-events-none block max-h-96 w-full rounded-lg bg-black"
                  src={url}
                  muted
                  playsInline
                  preload="metadata"
                />
              </button>
            ) : (
              <button
                key={`${url}-${index}`}
                type="button"
                className="block w-full"
                aria-label={`Open image ${index + 1}`}
                onClick={() => setViewerIndex(index)}
              >
                <img
                  src={url}
                  alt=""
                  className="max-h-96 w-full rounded-lg object-cover"
                />
              </button>
            ),
          )
        )}
      </div>
      )}
      {open ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setViewerIndex(null)}
        >
          <div
            className="relative flex w-full max-w-3xl items-center justify-center"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close"
              className="absolute -top-10 right-0 rounded-full bg-white/15 p-1.5 text-white"
              onClick={() => setViewerIndex(null)}
            >
              <X className="h-4 w-4" />
            </button>
            {viewerIndex > 0 ? (
              <button
                type="button"
                aria-label={`Previous ${label}`}
                className="absolute left-2 z-10 rounded-full bg-white/15 p-2 text-white"
                onClick={() => setViewerIndex(viewerIndex - 1)}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : null}
            {mediaType === 'video' ? (
              <video
                key={current}
                className="max-h-[80vh] w-full rounded-lg bg-black"
                src={current}
                controls
                autoPlay
                playsInline
              />
            ) : (
              <img
                src={current}
                alt=""
                className="max-h-[80vh] w-full rounded-lg object-contain"
              />
            )}
            {viewerIndex < count - 1 ? (
              <button
                type="button"
                aria-label={`Next ${label}`}
                className="absolute right-2 z-10 rounded-full bg-white/15 p-2 text-white"
                onClick={() => setViewerIndex(viewerIndex + 1)}
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

function PostCard({
  post,
  share,
  currentUserId,
  comments,
  commentDraft,
  onCommentDraft,
  sharePending,
  commentPending,
  highlightCommentId,
  initialPanel = null,
  startWithComments = false,
  onShare,
  onDelete,
  onAddComment,
}) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const avatarClickRef = useRef(false);
  const menuRef = useRef(null);
  const [panel, setPanel] = useState(
    highlightCommentId || startWithComments ? 'comments' : initialPanel,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState(null);
  /** The reaction being saved: null while removing it, undefined when idle. */
  const [reacting, setReacting] = useState(undefined);
  const accessToken = useSelector((state) => state.auth.accessToken);
  const likers = useSelector((state) =>
    post?.id ? state.feed.likersByPost[post.id] : null,
  );
  const sharers = useSelector((state) =>
    post?.id ? state.feed.sharersByPost[post.id] : null,
  );

  useEffect(() => {
    if (highlightCommentId || startWithComments) setPanel('comments');
    else if (initialPanel) setPanel(initialPanel);
  }, [highlightCommentId, startWithComments, initialPanel]);

  useEffect(() => {
    setNotice(null);
  }, [panel, post?.id]);

  useEffect(() => {
    if (!panel || !post?.id) return;
    if (panel === 'comments') dispatch(loadComments(post.id));
    if (panel === 'likes') dispatch(loadPostLikers(post.id));
    if (panel === 'shares') dispatch(loadPostSharers(post.id));
  }, [panel, post?.id, post?.reactionVersion, post?.shareCount, post?.commentCount, dispatch]);

  useEffect(() => {
    if (!panel) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setPanel(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panel]);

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

  function showActionResult(result, successFallback, errorFallback) {
    if (!result) return;
    if (result.meta?.requestStatus === 'fulfilled') {
      setNotice({
        type: 'success',
        message: result.payload?.message || successFallback,
      });
      return;
    }
    if (result.meta?.requestStatus === 'rejected') {
      const payload = result.payload;
      setNotice({
        type: 'error',
        message:
          (typeof payload === 'string' ? payload : payload?.message) || errorFallback,
      });
    }
  }

  async function react(reaction) {
    if (reacting !== undefined) return;
    setReacting(reaction);
    const result = await dispatch(reactToPost({ postId: post.id, reaction }));
    setReacting(undefined);
    if (reaction && reactToPost.fulfilled.match(result)) floatReaction(reaction);
    showActionResult(result, 'Reaction saved.', 'Failed to save your reaction');
  }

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

  if (!post) return null;
  const isOwner = post.authorId === currentUserId;
  const authorName = post.author?.fullName || 'User';

  return (
    <article
      id={share ? `share-${share.id}` : `post-${post.id}`}
      data-post-id={post.id}
      className="fb-card rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200"
    >
      {share ? (
        <p className="mb-3 text-sm text-slate-600">
          <Link to={`/users/${share.sharerId}`} className="font-semibold text-slate-900">
            {share.sharer?.fullName || 'Someone'}
          </Link>{' '}
          shared{' '}
          <Link to={`/users/${post.authorId}`} className="font-semibold text-slate-900">
            {post.author?.fullName || 'Someone'}
          </Link>
          &apos;s post
        </p>
      ) : null}
      <div className="relative z-20 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="shrink-0 rounded-full"
            aria-label={`${authorName} profile photo`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onAuthorAvatar(post.authorId);
            }}
          >
            <StoryAvatarRing authorId={post.authorId}>
              <PersonFace user={post.author} name={authorName} />
            </StoryAvatarRing>
          </button>
          <Link
            to={`/users/${post.authorId}#posts`}
            className="font-semibold text-slate-900"
            onClick={(event) => event.stopPropagation()}
          >
            {authorName}
          </Link>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-xs text-slate-500">{formatTimestamp(post.createdAt)}</span>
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
                    onDelete(post.id);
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
      {post.content && post.backgroundColor && post.mediaType === 'none' ? (
        <div className="fb-text-post mt-3 rounded-lg" style={{ backgroundColor: post.backgroundColor }}>
          <p>{post.content}</p>
        </div>
      ) : post.content ? (
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{post.content}</p>
      ) : null}
      {post.mediaUrls?.length ? (
        <PostMedia
          urls={post.mediaUrls.map((url) => mediaSrc(url, post.author, accessToken))}
          mediaType={post.mediaType}
        />
      ) : null}

      <div className="relative z-10 mt-4 flex items-center gap-6 has-[[data-reaction-picker]]:z-30 text-sm text-slate-700">
        <ReactionBar
          post={post}
          canReact={!isOwner}
          pending={reacting}
          onReact={react}
          onShowPeople={() => setPanel('likes')}
        />
        <button
          type="button"
          aria-label={`${post.commentCount ?? 0} comments`}
          className="inline-flex items-center gap-2 hover:text-slate-900"
          onClick={() => setPanel('comments')}
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          {post.commentCount ?? 0}
        </button>
        <button
          type="button"
          aria-label={`${post.shareCount ?? 0} shares`}
          className="inline-flex items-center gap-2 hover:text-slate-900"
          onClick={() => setPanel('shares')}
        >
          <Share2 className="h-5 w-5" aria-hidden="true" />
          {post.shareCount ?? 0}
        </button>
      </div>

      <CommentPreview
        comment={post.latestComment}
        count={post.commentCount}
        onOpen={() => setPanel('comments')}
      />

      {!panel && notice?.type === 'error' ? (
        <div className="mt-3">
          <Alert type="error" message={notice.message} />
        </div>
      ) : null}

      {panel ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setPanel(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                {panel === 'likes' ? <SmilePlus className="h-4 w-4" /> : null}
                {panel === 'comments' ? <MessageCircle className="h-4 w-4" /> : null}
                {panel === 'shares' ? <Share2 className="h-4 w-4" /> : null}
                {panel === 'likes' ? 'Reactions' : panel === 'comments' ? 'Comments' : 'Shares'}
              </h2>
              <button
                type="button"
                aria-label="Close"
                className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
                onClick={() => setPanel(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto">
              <Alert type={notice?.type === 'error' ? 'error' : 'success'} message={notice?.message} />
              {panel === 'likes' ? (
                likers == null ? (
                  <RowSkeleton label="Loading reactions…" />
                ) : likers.length === 0 ? (
                  <EmptyState
                    icon={SmilePlus}
                    title="No reactions yet"
                    text={isOwner ? 'Reactions from other people will show up here.' : 'Be the first to react.'}
                  />
                ) : (
                  likers.map((person) => (
                    <Link
                      key={person.id}
                      to={`/users/${person.id}`}
                      className="flex items-center gap-2 text-sm font-medium text-slate-900"
                      onClick={() => setPanel(null)}
                    >
                      <PersonFace user={person} name={person.fullName} />
                      <span className="min-w-0 flex-1 truncate">{person.fullName}</span>
                      <span
                        role="img"
                        aria-label={reactionById(person.reaction)?.label}
                        className="text-lg"
                      >
                        {reactionById(person.reaction)?.emoji}
                      </span>
                    </Link>
                  ))
                )
              ) : null}

              {panel === 'shares' ? (
                sharers == null ? (
                  <RowSkeleton label="Loading shares…" />
                ) : sharers.length === 0 ? (
                  <EmptyState
                    icon={Share2}
                    title="No shares yet"
                    text={isOwner ? 'People who share this will show up here.' : 'Share it with your friends.'}
                  />
                ) : (
                  sharers.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3">
                      <Link
                        to={`/users/${item.user?.id || ''}`}
                        className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-900"
                        onClick={() => setPanel(null)}
                      >
                        <PersonFace user={item.user} name={item.user?.fullName} />
                        <span className="truncate">{item.user?.fullName || 'User'}</span>
                      </Link>
                      <span className="shrink-0 text-xs text-slate-500">
                        {formatTimestamp(item.createdAt)}
                      </span>
                    </div>
                  ))
                )
              ) : null}

              {panel === 'comments' ? (
                comments == null ? (
                  <RowSkeleton label="Loading comments…" />
                ) : comments.length === 0 ? (
                  <EmptyState
                    icon={MessageCircle}
                    title="No comments yet"
                    text={isOwner ? 'Comments from other people will show up here.' : 'Be the first to say something.'}
                  />
                ) : (
                  comments.map((comment) => (
                    <div
                      key={comment.id}
                      data-comment-id={comment.id}
                      className={`text-sm ${highlightCommentId === comment.id ? 'rounded bg-sky-50 p-2' : ''}`}
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                        <PersonFace user={comment.author} name={comment.author?.fullName} />
                        {comment.author?.fullName || 'User'}
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        {formatTimestamp(comment.createdAt)}
                      </span>
                      <p className="text-slate-700">{comment.content}</p>
                    </div>
                  ))
                )
              ) : null}
            </div>

            {panel === 'likes' && !isOwner ? (
              <div className="mt-4 border-t border-slate-200 pt-3">
                <ReactionChoices
                  selected={reacting === undefined ? post.viewerReaction : reacting}
                  disabled={reacting !== undefined}
                  onPick={react}
                />
              </div>
            ) : null}
            {panel === 'shares' && !isOwner && !post.viewerHasShared ? (
              <button
                type="button"
                disabled={sharePending}
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                onClick={async () => {
                  showActionResult(
                    await onShare(post.id),
                    'Post shared.',
                    'Failed to share post',
                  );
                }}
              >
                <Share2 className="h-4 w-4" />
                Share
              </button>
            ) : null}
            {panel === 'comments' && !isOwner ? (
              <form
                className="mt-4 flex gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (commentPending) return;
                  if (!commentDraft?.trim()) {
                    setNotice({ type: 'error', message: 'Comment cannot be empty.' });
                    return;
                  }
                  showActionResult(
                    await onAddComment(post.id),
                    'Comment published.',
                    'Failed to add comment',
                  );
                }}
              >
                <input
                  className="flex-1 rounded border px-2 py-1 text-sm"
                  placeholder="Write a comment…"
                  value={commentDraft}
                  onChange={(event) => onCommentDraft(post.id, event.target.value)}
                />
                <button
                  type="submit"
                  disabled={commentPending}
                  className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-60"
                >
                  Comment
                </button>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

export default PostCard;
