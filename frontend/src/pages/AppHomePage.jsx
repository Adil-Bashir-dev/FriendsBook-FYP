import { useEffect, useRef, useState } from 'react';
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

const TEXT_STORY_COLORS = [
  '#312e81',
  '#6d28d9',
  '#9f1239',
  '#0f766e',
  '#c2410c',
  '#075985',
];

function readVideoDuration(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const duration = video.duration;
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read video duration.'));
    };
    video.src = url;
  });
}

function AppHomePage() {
  const dispatch = useDispatch();
  const successTimer = useRef(null);

  const dismissSuccessSoon = (clearAction) => {
    window.clearTimeout(successTimer.current);
    successTimer.current = window.setTimeout(() => {
      dispatch(clearAction());
    }, 2500);
  };

  useEffect(() => () => window.clearTimeout(successTimer.current), []);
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
    deleteStatus: storyDeleteStatus,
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
  const [storyMode, setStoryMode] = useState('image');
  const [storyFile, setStoryFile] = useState(null);
  const [storyText, setStoryText] = useState('');
  const [storyDuration, setStoryDuration] = useState(null);
  const [storyFormError, setStoryFormError] = useState('');
  const [storyColor, setStoryColor] = useState(TEXT_STORY_COLORS[0]);

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
      return;
    }
    dispatch(fetchCurrentUser());
    dispatch(loadFeed());
    dispatch(loadStories());
  }, [accessToken, dispatch, navigate]);

  useEffect(() => {
    if (storyDeleteStatus !== 'failed' || !storiesError) return undefined;
    const timer = window.setTimeout(() => {
      dispatch(clearStoriesMessages());
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [storyDeleteStatus, storiesError, dispatch]);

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
    dismissSuccessSoon(clearFeedMessages);
  };

  const resetStoryDraft = () => {
    setStoryFile(null);
    setStoryText('');
    setStoryDuration(null);
    setStoryFormError('');
    setStoryColor(TEXT_STORY_COLORS[0]);
  };

  const onStoryFile = async (event) => {
    const file = event.target.files?.[0] || null;
    setStoryFile(null);
    setStoryDuration(null);
    setStoryFormError('');
    if (!file) return;

    if (storyMode === 'image') {
      if (!['image/jpeg', 'image/png'].includes(file.type)) {
        setStoryFormError('Use a JPG or PNG image.');
        event.target.value = '';
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setStoryFormError('Image exceeds 5MB limit.');
        event.target.value = '';
        return;
      }
      setStoryFile(file);
      return;
    }

    if (file.type !== 'video/mp4') {
      setStoryFormError('Use an MP4 video.');
      event.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setStoryFormError('Video exceeds 10MB limit.');
      event.target.value = '';
      return;
    }
    try {
      const duration = await readVideoDuration(file);
      if (!Number.isFinite(duration) || duration <= 0) {
        setStoryFormError('Could not read the video duration.');
        event.target.value = '';
        return;
      }
      if (duration > 30) {
        setStoryFormError('Video cannot exceed 30 seconds.');
        event.target.value = '';
        return;
      }
      setStoryDuration(duration);
      setStoryFile(file);
    } catch {
      setStoryFormError('Could not read the video duration.');
      event.target.value = '';
    }
  };

  const onCreateStory = async (event) => {
    event.preventDefault();
    dispatch(clearStoriesMessages());
    const caption = storyText.trim();
    if (caption.length > 200) {
      setStoryFormError('Story text cannot exceed 200 characters.');
      return;
    }
    if (storyMode === 'text') {
      if (!caption) {
        setStoryFormError('Write the story text first.');
        return;
      }
    } else if (!storyFile) {
      setStoryFormError(
        storyMode === 'video'
          ? 'Choose an MP4 video up to 30 seconds and 10MB.'
          : 'Choose a JPG or PNG image up to 5MB.',
      );
      return;
    } else if (storyMode === 'video' && (!storyDuration || storyDuration > 30)) {
      setStoryFormError('Video cannot exceed 30 seconds.');
      return;
    }

    setStoryFormError('');
    const result = await dispatch(
      createStory({
        file: storyMode === 'text' ? null : storyFile,
        caption,
        durationSeconds: storyMode === 'video' ? storyDuration : undefined,
        backgroundColor: storyMode === 'text' ? storyColor : undefined,
      }),
    );
    if (createStory.rejected.match(result)) {
      return;
    }
    resetStoryDraft();
    setShowStoryUpload(false);
    dispatch(loadStories());
    dismissSuccessSoon(clearStoriesMessages);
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
        onOpenRing={(ring) => {
          const stories = ring.stories || [];
          const unseenIndex = stories.findIndex(
            (story) => story.viewerHasViewed !== true,
          );
          dispatch(
            openStoryViewer({
              ring,
              index: unseenIndex >= 0 ? unseenIndex : 0,
            }),
          );
        }}
      >
      {showStoryUpload ? (
        <div className="mt-4 border-t border-slate-200 pt-4">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">Add Story</h2>
          <div className="mb-3 flex gap-2">
            {[
              ['text', 'Text'],
              ['image', 'Photo'],
              ['video', 'Video'],
            ].map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  storyMode === mode
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-300 text-slate-700'
                }`}
                onClick={() => {
                  setStoryMode(mode);
                  resetStoryDraft();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mb-3 text-xs text-slate-500">
            {storyMode === 'text'
              ? 'Write a text story. It expires in 24 hours.'
              : storyMode === 'video'
                ? 'MP4 only, up to 30 seconds and 10MB. Caption is optional.'
                : 'JPG or PNG, max 5MB. Caption is optional.'}
          </p>
          <form className="space-y-3" onSubmit={onCreateStory}>
            {storyMode === 'text' ? (
              <>
                <div>
                  <p className="mb-2 text-xs font-medium text-slate-600">
                    Background
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {TEXT_STORY_COLORS.map((color) => {
                      const selected = storyColor === color;
                      return (
                        <button
                          key={color}
                          type="button"
                          aria-label={`Background ${color}`}
                          aria-pressed={selected}
                          className={`h-8 w-8 cursor-pointer rounded-full ring-offset-2 ${
                            selected ? 'ring-2 ring-slate-900' : 'ring-1 ring-slate-200'
                          }`}
                          style={{ backgroundColor: color }}
                          onClick={() => setStoryColor(color)}
                        />
                      );
                    })}
                  </div>
                </div>
                <textarea
                  value={storyText}
                  maxLength={200}
                  rows={4}
                  placeholder="What's happening?"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-white placeholder:text-white/70"
                  style={{ backgroundColor: storyColor }}
                  onChange={(e) => setStoryText(e.target.value)}
                />
              </>
            ) : (
              <>
                <input
                  key={storyMode}
                  type="file"
                  accept={storyMode === 'video' ? 'video/mp4' : 'image/jpeg,image/png'}
                  onChange={onStoryFile}
                />
                <input
                  type="text"
                  value={storyText}
                  maxLength={200}
                  placeholder="Caption (optional)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  onChange={(e) => setStoryText(e.target.value)}
                />
              </>
            )}
            {storyFormError ? (
              <p className="text-sm text-rose-700">{storyFormError}</p>
            ) : null}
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
                  resetStoryDraft();
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      ) : null}
      </StoriesBar>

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
