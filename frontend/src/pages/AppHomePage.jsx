import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AppShell from '../components/layout/AppShell';
import StoriesBar from '../components/stories/StoriesBar';
import StoryViewer from '../components/stories/StoryViewer';
import { fetchCurrentUser } from '../features/auth/authSlice';
import {
  addComment,
  clearFeedMessages,
  createPost,
  createReel,
  deletePost,
  dislikePost,
  likePost,
  likeReel,
  loadComments,
  loadFeed,
  reportPost,
} from '../features/feed/feedSlice';
import {
  clearStoriesMessages,
  createStory,
  loadStories,
  openStoryViewer,
} from '../features/stories/storiesSlice';
import { formatTimestamp } from '../utils/time';

function AppHomePage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const { items, status, error, info, commentsByPost, createStatus } =
    useSelector((state) => state.feed);
  const {
    rings,
    status: storiesStatus,
    createStatus: storyCreateStatus,
    error: storiesError,
    info: storiesInfo,
  } = useSelector((state) => state.stories);

  const [showComposer, setShowComposer] = useState(false);
  const [composerMode, setComposerMode] = useState('post');
  const [content, setContent] = useState('');
  const [files, setFiles] = useState([]);
  const [reelFile, setReelFile] = useState(null);
  const [reelCaption, setReelCaption] = useState('');
  const [commentDrafts, setCommentDrafts] = useState({});
  const [reportDrafts, setReportDrafts] = useState({});
  const [showStoryUpload, setShowStoryUpload] = useState(false);
  const [storyFile, setStoryFile] = useState(null);

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
      return;
    }
    dispatch(fetchCurrentUser());
    dispatch(loadFeed());
    dispatch(loadStories());
  }, [accessToken, dispatch, navigate]);

  if (!accessToken) return null;

  const onCreate = async (event) => {
    event.preventDefault();
    dispatch(clearFeedMessages());
    let result;
    if (composerMode === 'post') {
      result = await dispatch(createPost({ content, files }));
    } else {
      result = await dispatch(createReel({ caption: reelCaption, file: reelFile }));
    }

    // D6=A: keep draft on reject so the user can edit and resubmit
    const rejected =
      createPost.rejected.match(result) || createReel.rejected.match(result);
    if (rejected) {
      return;
    }

    setContent('');
    setFiles([]);
    setReelFile(null);
    setReelCaption('');
    setShowComposer(false);
    dispatch(loadFeed());
  };

  const onCreateStory = async (event) => {
    event.preventDefault();
    dispatch(clearStoriesMessages());
    if (!storyFile) return;
    const result = await dispatch(createStory(storyFile));
    if (createStory.rejected.match(result)) {
      return;
    }
    setStoryFile(null);
    setShowStoryUpload(false);
    dispatch(loadStories());
  };

  const feedError = error || storiesError;
  const feedInfo = info || storiesInfo;

  return (
    <AppShell title="Home Feed">
      <Alert type="error" message={feedError} />
      <Alert type="success" message={feedInfo} />

      <StoriesBar
        rings={rings}
        loading={storiesStatus === 'loading'}
        currentUserId={user?.id}
        onAddStory={() => setShowStoryUpload(true)}
        onOpenRing={(ring) =>
          dispatch(
            openStoryViewer({
              ring,
              index: 0,
            }),
          )
        }
      />

      {showStoryUpload ? (
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">Add Story</h2>
          <p className="mb-3 text-xs text-slate-500">
            JPG or PNG only, max 5MB. Content is checked by AI before publishing.
          </p>
          <form className="space-y-3" onSubmit={onCreateStory}>
            <input
              type="file"
              accept="image/jpeg,image/png"
              required
              onChange={(e) => setStoryFile(e.target.files?.[0] || null)}
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
                disabled={storyCreateStatus === 'loading'}
              >
                {storyCreateStatus === 'loading' ? 'Uploading…' : 'Share story'}
              </button>
              <button
                type="button"
                className="rounded-lg border px-4 py-2 text-sm"
                onClick={() => {
                  setShowStoryUpload(false);
                  setStoryFile(null);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <StoryViewer />

      <section className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200">
        <button
          type="button"
          className="w-full rounded-lg border border-dashed border-slate-300 px-4 py-3 text-left text-sm text-slate-600"
          onClick={() => setShowComposer(true)}
        >
          What&apos;s on your mind{user?.fullName ? `, ${user.fullName}` : ''}?
        </button>
      </section>

      {showComposer ? (
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="mb-3 flex gap-2">
            <button
              type="button"
              className={`rounded px-3 py-1 text-sm ${composerMode === 'post' ? 'bg-slate-900 text-white' : 'border'}`}
              onClick={() => setComposerMode('post')}
            >
              Post
            </button>
            <button
              type="button"
              className={`rounded px-3 py-1 text-sm ${composerMode === 'reel' ? 'bg-slate-900 text-white' : 'border'}`}
              onClick={() => setComposerMode('reel')}
            >
              Reel
            </button>
          </div>
          <form className="space-y-3" onSubmit={onCreate}>
            {composerMode === 'post' ? (
              <>
                <textarea
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  rows={4}
                  maxLength={2000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write something…"
                />
                <p className="text-xs text-slate-500">{content.length}/2000</p>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/gif,video/mp4"
                  multiple
                  onChange={(e) => setFiles(Array.from(e.target.files || []))}
                />
              </>
            ) : (
              <>
                <input
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  value={reelCaption}
                  onChange={(e) => setReelCaption(e.target.value)}
                  placeholder="Optional caption"
                />
                <input
                  type="file"
                  accept="video/mp4"
                  required
                  onChange={(e) => setReelFile(e.target.files?.[0] || null)}
                />
              </>
            )}
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
                disabled={createStatus === 'loading'}
              >
                {createStatus === 'loading' ? 'Publishing…' : 'Post'}
              </button>
              <button
                type="button"
                className="rounded-lg border px-4 py-2 text-sm"
                onClick={() => setShowComposer(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {status === 'loading' ? (
        <p className="text-sm text-slate-500">Loading feed…</p>
      ) : null}

      {status !== 'loading' && items.length === 0 ? (
        <p className="rounded-2xl bg-white/90 p-6 text-sm text-slate-500 ring-1 ring-slate-200">
          No posts yet. Follow friends or create the first post.
        </p>
      ) : null}

      <div className="space-y-4">
        {items.map((item) => {
          if (item.itemType === 'reel' && item.reel) {
            const reel = item.reel;
            return (
              <article
                key={`reel-${reel.id}`}
                className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200"
              >
                <div className="flex items-center justify-between">
                  <Link
                    to={`/users/${reel.authorId}`}
                    className="font-semibold text-slate-900"
                  >
                    {reel.author?.fullName || 'User'}
                  </Link>
                  <span className="text-xs text-slate-500">
                    Reel · {formatTimestamp(reel.createdAt)}
                  </span>
                </div>
                {reel.caption ? (
                  <p className="mt-2 text-sm text-slate-700">{reel.caption}</p>
                ) : null}
                <video
                  className="mt-3 max-h-96 w-full rounded-lg bg-black"
                  src={reel.videoUrl}
                  controls
                />
                <div className="mt-3 flex gap-3 text-sm">
                  <button
                    type="button"
                    className="font-medium text-slate-700"
                    onClick={() => dispatch(likeReel(reel.id))}
                  >
                    {reel.viewerHasLiked ? 'Unlike' : 'Like'} ({reel.likeCount})
                  </button>
                  <span className="text-slate-500">{reel.views} views</span>
                </div>
              </article>
            );
          }

          const post = item.post;
          if (!post) return null;
          const comments = commentsByPost[post.id] || [];
          const isOwner = post.authorId === user?.id;

          return (
            <article
              key={`post-${post.id}`}
              className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200"
            >
              <div className="flex items-center justify-between">
                <Link
                  to={`/users/${post.authorId}`}
                  className="font-semibold text-slate-900"
                >
                  {post.author?.fullName || 'User'}
                </Link>
                <span className="text-xs text-slate-500">
                  {formatTimestamp(post.createdAt)}
                </span>
              </div>
              {post.content ? (
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
                  {post.content}
                </p>
              ) : null}
              {post.mediaUrls?.length ? (
                <div className="mt-3 grid gap-2">
                  {post.mediaType === 'video' ? (
                    <video
                      className="max-h-96 w-full rounded-lg bg-black"
                      src={post.mediaUrls[0]}
                      controls
                    />
                  ) : (
                    post.mediaUrls.map((url) => (
                      <img
                        key={url}
                        src={url}
                        alt=""
                        className="max-h-96 w-full rounded-lg object-cover"
                      />
                    ))
                  )}
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <button
                  type="button"
                  className={`rounded px-2 py-1 ${post.viewerReaction === 'like' ? 'bg-sky-100 text-sky-800' : 'border'}`}
                  onClick={() => dispatch(likePost(post.id))}
                >
                  Like ({post.likeCount})
                </button>
                <button
                  type="button"
                  className={`rounded px-2 py-1 ${post.viewerReaction === 'dislike' ? 'bg-rose-100 text-rose-800' : 'border'}`}
                  onClick={() => dispatch(dislikePost(post.id))}
                >
                  Dislike ({post.dislikeCount})
                </button>
                <button
                  type="button"
                  className="rounded border px-2 py-1"
                  onClick={() => dispatch(loadComments(post.id))}
                >
                  Comments ({post.commentCount})
                </button>
                {isOwner ? (
                  <button
                    type="button"
                    className="rounded border px-2 py-1 text-rose-700"
                    onClick={() => {
                      if (window.confirm('Delete this post?')) {
                        dispatch(deletePost(post.id));
                      }
                    }}
                  >
                    Delete
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rounded border px-2 py-1"
                    onClick={() =>
                      setReportDrafts((prev) => ({
                        ...prev,
                        [post.id]: prev[post.id] ?? '',
                      }))
                    }
                  >
                    Report
                  </button>
                )}
              </div>

              {reportDrafts[post.id] !== undefined && !isOwner ? (
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await dispatch(
                      reportPost({
                        postId: post.id,
                        reason: reportDrafts[post.id],
                      }),
                    );
                    setReportDrafts((prev) => {
                      const next = { ...prev };
                      delete next[post.id];
                      return next;
                    });
                  }}
                >
                  <input
                    className="flex-1 rounded border px-2 py-1 text-sm"
                    placeholder="Report reason"
                    value={reportDrafts[post.id]}
                    onChange={(e) =>
                      setReportDrafts((prev) => ({
                        ...prev,
                        [post.id]: e.target.value,
                      }))
                    }
                    required
                  />
                  <button type="submit" className="rounded bg-slate-900 px-3 py-1 text-xs text-white">
                    Submit
                  </button>
                </form>
              ) : null}

              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                {comments.map((c) => (
                  <div key={c.id} className="text-sm">
                    <span className="font-medium text-slate-800">
                      {c.author?.fullName || 'User'}
                    </span>
                    <span className="ml-2 text-xs text-slate-500">
                      {formatTimestamp(c.createdAt)}
                    </span>
                    <p className="text-slate-700">{c.content}</p>
                  </div>
                ))}
                <form
                  className="flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const text = commentDrafts[post.id]?.trim();
                    if (!text) return;
                    const result = await dispatch(
                      addComment({ postId: post.id, content: text }),
                    );
                    if (addComment.rejected.match(result)) {
                      return;
                    }
                    setCommentDrafts((prev) => ({ ...prev, [post.id]: '' }));
                    dispatch(loadComments(post.id));
                  }}
                >
                  <input
                    className="flex-1 rounded border px-2 py-1 text-sm"
                    placeholder="Write a comment…"
                    value={commentDrafts[post.id] || ''}
                    onChange={(e) =>
                      setCommentDrafts((prev) => ({
                        ...prev,
                        [post.id]: e.target.value,
                      }))
                    }
                  />
                  <button
                    type="submit"
                    className="rounded bg-slate-900 px-3 py-1 text-xs text-white"
                  >
                    Comment
                  </button>
                </form>
              </div>
            </article>
          );
        })}
      </div>
    </AppShell>
  );
}

export default AppHomePage;
