import { Heart, MessageCircle, Share2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  addReelComment,
  likeReel,
  loadReelComments,
  loadReelLikers,
  loadReelSharers,
  shareReel,
} from '../../features/feed/feedSlice';
import ProfileImage from '../ProfileImage';
import { nameInitials } from '../../utils/nameInitials';
import { formatTimestamp } from '../../utils/time';
import Alert from '../auth/Alert';

function PersonFace({ user, name }) {
  return (
    <ProfileImage src={user?.profilePicture} className="h-9 w-9 rounded-full object-cover">
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
        {nameInitials(name)}
      </span>
    </ProfileImage>
  );
}

function ReelActions({ reel }) {
  const dispatch = useDispatch();
  const currentUserId = useSelector((state) => state.auth.user?.id);
  const overlay = useSelector((state) =>
    reel?.id ? state.feed.reelOverlays?.[reel.id] : null,
  );
  const live = overlay ? { ...reel, ...overlay } : reel;
  const comments = useSelector((state) =>
    reel?.id ? state.feed.commentsByReel?.[reel.id] : null,
  );
  const likers = useSelector((state) =>
    reel?.id ? state.feed.likersByReel?.[reel.id] : null,
  );
  const sharers = useSelector((state) =>
    reel?.id ? state.feed.sharersByReel?.[reel.id] : null,
  );
  const [panel, setPanel] = useState(null);
  const [notice, setNotice] = useState(null);
  const [draft, setDraft] = useState('');
  const [likePending, setLikePending] = useState(false);
  const [sharePending, setSharePending] = useState(false);
  const [commentPending, setCommentPending] = useState(false);

  useEffect(() => {
    setNotice(null);
  }, [panel, reel?.id]);

  useEffect(() => {
    if (!panel || !reel?.id) return;
    if (panel === 'comments') dispatch(loadReelComments(reel.id));
    if (panel === 'likes') dispatch(loadReelLikers(reel.id));
    if (panel === 'shares') dispatch(loadReelSharers(reel.id));
  }, [panel, reel?.id, live?.likeCount, live?.commentCount, live?.shareCount, dispatch]);

  useEffect(() => {
    if (!panel) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setPanel(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panel]);

  if (!live) return null;
  const isOwner = live.authorId === currentUserId;
  const liked = live.viewerHasLiked === true;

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
        message: (typeof payload === 'string' ? payload : payload?.message) || errorFallback,
      });
    }
  }

  return (
    <>
      <div className="relative z-10 mt-3 flex items-center gap-4 text-sm text-slate-700">
        <button type="button" className="inline-flex items-center gap-1.5" onClick={() => setPanel('likes')}>
          <Heart className={`h-4 w-4 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
          {live.likeCount ?? 0}
        </button>
        <button type="button" className="inline-flex items-center gap-1.5" onClick={() => setPanel('comments')}>
          <MessageCircle className="h-4 w-4" />
          {live.commentCount ?? 0}
        </button>
        <button type="button" className="inline-flex items-center gap-1.5" onClick={() => setPanel('shares')}>
          <Share2 className="h-4 w-4" />
          {live.shareCount ?? 0}
        </button>
      </div>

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
                {panel === 'likes' ? <Heart className="h-4 w-4 fill-rose-500 text-rose-500" /> : null}
                {panel === 'comments' ? <MessageCircle className="h-4 w-4" /> : null}
                {panel === 'shares' ? <Share2 className="h-4 w-4" /> : null}
                {panel === 'likes' ? 'Likes' : panel === 'comments' ? 'Comments' : 'Shares'}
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
                  <p className="text-sm text-slate-500">Loading likes…</p>
                ) : likers.length === 0 ? (
                  <p className="text-sm text-slate-500">No likes yet.</p>
                ) : (
                  likers.map((person) => (
                    <Link
                      key={person.id}
                      to={`/users/${person.id}`}
                      className="flex items-center gap-2 text-sm font-medium text-slate-900"
                      onClick={() => setPanel(null)}
                    >
                      <PersonFace user={person} name={person.fullName} />
                      {person.fullName}
                    </Link>
                  ))
                )
              ) : null}
              {panel === 'shares' ? (
                sharers == null ? (
                  <p className="text-sm text-slate-500">Loading shares…</p>
                ) : sharers.length === 0 ? (
                  <p className="text-sm text-slate-500">No shares yet.</p>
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
                  <p className="text-sm text-slate-500">Loading comments…</p>
                ) : comments.length === 0 ? (
                  <p className="text-sm text-slate-500">No comments yet.</p>
                ) : (
                  comments.map((comment) => (
                    <div key={comment.id} className="text-sm">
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
            {panel === 'likes' && !isOwner && !liked ? (
              <button
                type="button"
                disabled={likePending}
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                onClick={async () => {
                  setLikePending(true);
                  const result = await dispatch(likeReel(live.id));
                  setLikePending(false);
                  showActionResult(result, 'Reel liked.', 'Failed to like reel');
                }}
              >
                <Heart className="h-4 w-4" />
                Like
              </button>
            ) : null}
            {panel === 'shares' && !isOwner && !live.viewerHasShared ? (
              <button
                type="button"
                disabled={sharePending}
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                onClick={async () => {
                  setSharePending(true);
                  const result = await dispatch(shareReel(live.id));
                  setSharePending(false);
                  showActionResult(result, 'Reel shared.', 'Failed to share reel');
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
                  if (!draft.trim()) {
                    setNotice({ type: 'error', message: 'Comment cannot be empty.' });
                    return;
                  }
                  setCommentPending(true);
                  const result = await dispatch(
                    addReelComment({ reelId: live.id, content: draft.trim() }),
                  );
                  setCommentPending(false);
                  if (result.meta?.requestStatus === 'fulfilled') setDraft('');
                  showActionResult(result, 'Comment published.', 'Failed to add comment');
                }}
              >
                <input
                  className="flex-1 rounded border px-2 py-1 text-sm"
                  placeholder="Write a comment…"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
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
    </>
  );
}

export default ReelActions;
