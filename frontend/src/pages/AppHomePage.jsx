import { Fragment, useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Plus, Type, Video } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import OnlineFriends from '../components/friends/OnlineFriends';
import AppShell from '../components/layout/AppShell';
import Toasts from '../components/ui/Toasts';
import FeedEnd from '../components/posts/FeedEnd';
import ImageCropper, { cropImageFile } from '../components/posts/ImageCropper';
import PostCard from '../components/posts/PostCard';
import ReelCard from '../components/posts/ReelCard';
import StoriesBar from '../components/stories/StoriesBar';
import { PostSkeleton } from '../components/ui/Skeleton';
import ProfileImage from '../components/ProfileImage';
import { nameInitials } from '../utils/nameInitials';
import { fetchCurrentUser } from '../features/auth/authSlice';
import {
  addComment,
  clearFeedMessages,
  createPost,
  createReel,
  deletePost,
  deleteReel,
  ensurePost,
  likePost,
  loadComments,
  loadFeed,
  loadPostLikers,
  loadPostSharers,
  sharePost,
} from '../features/feed/feedSlice';
import {
  clearStoriesMessages,
  createStory,
  loadStories,
  openStoryViewer,
} from '../features/stories/storiesSlice';

const TEXT_STORY_COLORS = [
  '#312e81',
  '#6d28d9',
  '#9f1239',
  '#0f766e',
  '#c2410c',
  '#075985',
];

const COMPOSER_MODES = [
  { mode: 'text', label: 'Text', Icon: Type, tone: 'text-indigo-600' },
  { mode: 'image', label: 'Image', Icon: ImageIcon, tone: 'text-emerald-600' },
  { mode: 'video', label: 'Video', Icon: Video, tone: 'text-sky-600' },
];

function ComposerModeButtons({ value, onSelect, className = 'mb-3' }) {
  return (
    <div className={`grid grid-cols-3 gap-2 ${className}`}>
      {COMPOSER_MODES.map(({ mode, label, Icon, tone }) => {
        const active = value === mode;
        return (
          <button
            key={mode}
            type="button"
            aria-pressed={active}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium ${
              active
                ? 'border-transparent bg-slate-900 text-white'
                : 'border-slate-300 text-slate-700'
            }`}
            onClick={() => onSelect(mode)}
          >
            <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : tone}`} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function MediaFileField({ inputKey, accept, multiple = false, files = [], onChange, kind }) {
  const selected = files.filter(Boolean);
  const isVideo = kind === 'video';
  const Icon = isVideo ? Video : ImageIcon;
  const title =
    selected.length === 0
      ? isVideo
        ? 'Choose a video'
        : multiple
          ? 'Choose images'
          : 'Choose an image'
      : selected.length === 1
        ? selected[0].name
        : `${selected.length} images selected`;
  const detail =
    selected.length === 0
      ? 'No file chosen'
      : selected.length === 1
        ? 'File selected'
        : selected.map((file) => file.name).join(', ');

  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 hover:bg-slate-100">
      <span
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
          isVideo ? 'bg-sky-50 text-sky-600' : 'bg-emerald-50 text-emerald-600'
        }`}
      >
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-800">{title}</span>
        <span className="block truncate text-xs text-slate-500">{detail}</span>
      </span>
      <input
        key={inputKey}
        className="sr-only"
        type="file"
        accept={accept}
        multiple={multiple || undefined}
        onChange={onChange}
      />
    </label>
  );
}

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
  const focusedPostRef = useRef('');
  const focusRefreshRef = useRef('');

  const dismissSuccessSoon = (clearAction) => {
    window.clearTimeout(successTimer.current);
    successTimer.current = window.setTimeout(() => {
      dispatch(clearAction());
    }, 2500);
  };

  useEffect(() => () => window.clearTimeout(successTimer.current), []);
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const signedIn = Boolean(accessToken);
  const { items, openedPost, status, error, info, commentsByPost, createStatus } =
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
  const [composerMode, setComposerMode] = useState('text');
  const [content, setContent] = useState('');
  const [textBackground, setTextBackground] = useState(TEXT_STORY_COLORS[0]);
  const [files, setFiles] = useState([]);
  const [imageAdjustments, setImageAdjustments] = useState([]);
  const [reelFile, setReelFile] = useState(null);
  const [reelCaption, setReelCaption] = useState('');
  const [commentDrafts, setCommentDrafts] = useState({});
  const [confirm, setConfirm] = useState(null);
  const [showStoryUpload, setShowStoryUpload] = useState(false);
  const [storyMode, setStoryMode] = useState('image');
  const [storyFile, setStoryFile] = useState(null);
  const [storyText, setStoryText] = useState('');
  const [storyDuration, setStoryDuration] = useState(null);
  const [storyFormError, setStoryFormError] = useState('');
  const [storyColor, setStoryColor] = useState(TEXT_STORY_COLORS[0]);
  const [postFormError, setPostFormError] = useState('');
  const [likePendingId, setLikePendingId] = useState(null);
  const [sharePendingId, setSharePendingId] = useState(null);
  const [commentPendingId, setCommentPendingId] = useState(null);
  const [focusedUnavailable, setFocusedUnavailable] = useState(false);
  const [searchParams] = useSearchParams();
  const focusPostId = searchParams.get('post');
  const focusCommentId = searchParams.get('comment');
  const focusQuery = searchParams.get('focus');
  const focusPanel = focusCommentId
    ? 'comments'
    : focusQuery === 'likes' || focusQuery === 'comments' || focusQuery === 'shares'
      ? focusQuery
      : null;

  useEffect(() => {
    if (!signedIn) {
      navigate('/login');
      return;
    }
    dispatch(fetchCurrentUser());
    dispatch(loadFeed());
    dispatch(loadStories());
    // Renewing an expired token while scrolling must not send the feed back to the top.
  }, [signedIn, dispatch, navigate]);

  useEffect(() => {
    if (storyDeleteStatus !== 'failed' || !storiesError) return undefined;
    const timer = window.setTimeout(() => {
      dispatch(clearStoriesMessages());
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [storyDeleteStatus, storiesError, dispatch]);

  useEffect(() => {
    if (!info) return undefined;
    const timer = window.setTimeout(() => {
      dispatch(clearFeedMessages());
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [info, dispatch]);

  useEffect(() => {
    setFocusedUnavailable(false);
    focusedPostRef.current = '';
    focusRefreshRef.current = '';
  }, [focusPostId]);

  useEffect(() => {
    if (!focusPostId) return undefined;
    const focusKey = `${focusPostId}:${focusCommentId || ''}:${focusPanel || ''}`;
    let cancelled = false;
    if (focusRefreshRef.current !== focusKey) {
      focusRefreshRef.current = focusKey;
      dispatch(ensurePost(focusPostId)).then((result) => {
        if (cancelled) return;
        if (ensurePost.rejected.match(result)) {
          setFocusedUnavailable(true);
        }
      });
      if (focusPanel === 'likes') dispatch(loadPostLikers(focusPostId));
      else if (focusPanel === 'shares') dispatch(loadPostSharers(focusPostId));
      else if (focusPanel === 'comments') dispatch(loadComments(focusPostId));
    }
    const found = openedPost?.id === focusPostId || items.some(
      (item) =>
        (item.itemType === 'post' && item.post?.id === focusPostId) ||
        (item.itemType === 'share' && item.share?.post?.id === focusPostId),
    );
    if (!found) {
      return () => {
        cancelled = true;
      };
    }
    if (focusedPostRef.current === focusKey) {
      return () => {
        cancelled = true;
      };
    }
    focusedPostRef.current = focusKey;
    const timer = window.setTimeout(() => {
      const target = focusCommentId
        ? document.querySelector(`[data-comment-id="${focusCommentId}"]`)
        : document.querySelector(`[data-post-id="${focusPostId}"]`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [focusPostId, focusCommentId, focusPanel, items, openedPost, dispatch]);

  if (!accessToken) return null;

  const onCreate = async (event) => {
    event.preventDefault();
    dispatch(clearFeedMessages());
    let result;
    if (composerMode !== 'reel') {
      setPostFormError('');
      const videos = files.filter((file) => file.type.startsWith('video/'));
      const images = files.filter((file) => file.type.startsWith('image/'));
      if (composerMode === 'text' && !content.trim()) {
        setPostFormError('Write something for your text post.');
        return;
      }
      if (composerMode === 'image' && images.length === 0) {
        setPostFormError('Choose at least one image.');
        return;
      }
      if (composerMode === 'image' && images.length > 10) {
        setPostFormError('A post can include at most 10 images.');
        return;
      }
      if (composerMode === 'video' && videos.length !== 1) {
        setPostFormError('Choose one MP4 video.');
        return;
      }
      let uploadFiles = composerMode === 'text' ? [] : composerMode === 'image' ? images : videos;
      if (composerMode === 'image' && imageAdjustments.length) {
        try {
          uploadFiles = await Promise.all(
            imageAdjustments.map((item) => cropImageFile(item.file, item)),
          );
        } catch {
          setPostFormError('Could not crop the selected image.');
          return;
        }
      }
      if (composerMode === 'video') {
        const video = videos[0];
        if (video.type !== 'video/mp4') {
          setPostFormError('Post videos must be MP4.');
          return;
        }
        if (video.size > 10 * 1024 * 1024) {
          setPostFormError('Video cannot exceed 10 MB.');
          return;
        }
        try {
          const duration = await readVideoDuration(video);
          if (!Number.isFinite(duration) || duration > 30) {
            setPostFormError('Video cannot exceed 30 seconds.');
            return;
          }
        } catch {
          setPostFormError('Could not read this video. Use an MP4 up to 30 seconds.');
          return;
        }
      }
      result = await dispatch(
        createPost({
          content,
          files: uploadFiles,
          backgroundColor:
            composerMode === 'text' ? textBackground || TEXT_STORY_COLORS[0] : '',
        }),
      );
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
    setTextBackground(TEXT_STORY_COLORS[0]);
    setFiles([]);
    setImageAdjustments([]);
    setReelFile(null);
    setReelCaption('');
    setShowComposer(false);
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

  // Where the feed moves from the viewer's interests to everything else.
  const lastMatchIndex = items.findLastIndex((item) => item.stage === 1);
  const firstRemainingIndex =
    lastMatchIndex >= 0
      ? items.findIndex((item, index) => index > lastMatchIndex && item.stage === 2)
      : -1;

  const feedError = error || storiesError;
  const feedInfo = info || storiesInfo;
  const focusedPost = focusPostId
    ? items.find((item) => item.itemType === 'post' && item.post?.id === focusPostId)?.post ||
      items.find((item) => item.itemType === 'share' && item.share?.post?.id === focusPostId)
        ?.share?.post ||
      (openedPost?.id === focusPostId ? openedPost : null)
    : null;

  return (
    <AppShell title="Home Feed">
      <OnlineFriends />
      <Toasts>
        <Alert type="error" message={feedError} />
        <Alert type="success" message={feedInfo} />
      </Toasts>

      {focusPostId ? (
        <section className="space-y-4">
          <Link to="/app" className="text-sm font-medium text-slate-700">
            Back to feed
          </Link>
          {focusedPost ? (
            <PostCard
              post={focusedPost}
              currentUserId={user?.id}
              comments={commentsByPost[focusedPost.id]}
              commentDraft={commentDrafts[focusedPost.id] || ''}
              onCommentDraft={(postId, value) =>
                setCommentDrafts((prev) => ({ ...prev, [postId]: value }))
              }
              likePending={likePendingId === focusedPost.id}
              sharePending={sharePendingId === focusedPost.id}
              commentPending={commentPendingId === focusedPost.id}
              highlightCommentId={focusCommentId}
              initialPanel={focusPanel}
              onLike={async (postId) => {
                setLikePendingId(postId);
                const result = await dispatch(likePost(postId));
                setLikePendingId(null);
                return result;
              }}
              onShare={async (postId) => {
                setSharePendingId(postId);
                const result = await dispatch(sharePost(postId));
                setSharePendingId(null);
                return result;
              }}
              onDelete={(postId) =>
                setConfirm({
                  message: 'Delete this post?',
                  action: () => dispatch(deletePost(postId)),
                })
              }
              onAddComment={async (postId) => {
                const text = commentDrafts[postId]?.trim();
                if (!text) return null;
                setCommentPendingId(postId);
                const result = await dispatch(addComment({ postId, content: text }));
                setCommentPendingId(null);
                if (addComment.fulfilled.match(result)) {
                  setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
                }
                return result;
              }}
            />
          ) : focusedUnavailable ? (
            <p className="rounded-2xl bg-white/90 p-6 text-sm text-slate-500 ring-1 ring-slate-200">
              This post is no longer available.
            </p>
          ) : (
            <PostSkeleton count={1} />
          )}
        </section>
      ) : (
        <>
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
        modes={
          showStoryUpload ? (
            <ComposerModeButtons
              className="mb-3"
              value={storyMode}
              onSelect={(mode) => {
                if (mode !== storyMode) {
                  setStoryMode(mode);
                  resetStoryDraft();
                }
              }}
            />
          ) : null
        }
      >
      {showStoryUpload ? (
        <div className="mb-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Create a story</h2>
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
                  placeholder="What's happening?"
                  className="fb-text-composer w-full rounded-lg border border-transparent"
                  style={{ backgroundColor: storyColor }}
                  onChange={(e) => setStoryText(e.target.value)}
                />
              </>
            ) : (
              <>
                <input
                  type="text"
                  value={storyText}
                  maxLength={200}
                  placeholder="Caption (optional)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  onChange={(e) => setStoryText(e.target.value)}
                />
                <MediaFileField
                  inputKey={storyMode}
                  accept={storyMode === 'video' ? 'video/mp4' : 'image/jpeg,image/png'}
                  files={storyFile ? [storyFile] : []}
                  onChange={onStoryFile}
                  kind={storyMode === 'video' ? 'video' : 'image'}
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

      <section className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-200">
        <h2 className="mb-3 text-lg font-semibold tracking-tight text-slate-900">
          Posts
        </h2>
        <button
          type="button"
          className="flex w-full items-center gap-3 rounded-2xl bg-slate-50 px-3 py-3 text-left hover:bg-slate-100"
          onClick={() => {
            setComposerMode('text');
            setTextBackground((current) => current || TEXT_STORY_COLORS[0]);
            setShowComposer(true);
          }}
        >
          <span className="relative shrink-0">
            <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-sm font-semibold text-slate-700">
              <ProfileImage src={user?.profilePicture} className="h-full w-full object-cover">
                {nameInitials(user?.fullName) || '+'}
              </ProfileImage>
            </span>
            <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white ring-2 ring-[var(--fb-elevated)]">
              <Plus className="h-3 w-3" />
            </span>
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-slate-900">
              What&apos;s on your mind{user?.fullName ? `, ${user.fullName}` : ''}?
            </span>
            <span className="block text-xs text-slate-500">
              Share a thought, a photo, or a video
            </span>
          </span>
        </button>
        {showComposer ? (
          <ComposerModeButtons
            className="mt-3"
            value={composerMode}
            onSelect={(mode) => {
              if (mode !== composerMode) {
                setPostFormError('');
                if (mode === 'text') {
                  setFiles([]);
                  setImageAdjustments([]);
                  setTextBackground((current) => current || TEXT_STORY_COLORS[0]);
                }
                if (mode === 'image' || mode === 'video') {
                  setFiles([]);
                  setImageAdjustments([]);
                }
                setComposerMode(mode);
              }
              setShowComposer(true);
            }}
          />
        ) : null}
      </section>

      {showComposer ? (
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Create a post</h2>
          <form className="space-y-3" onSubmit={onCreate}>
            {composerMode === 'text' ? (
              <>
                <textarea
                  className="fb-text-composer w-full rounded-lg border border-transparent"
                  maxLength={2000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write something…"
                  style={{ backgroundColor: textBackground || TEXT_STORY_COLORS[0] }}
                />
                <p className="text-xs text-slate-500">{content.length}/2000</p>
                <div>
                  <p className="mb-2 text-xs font-medium text-slate-600">
                    Background
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {TEXT_STORY_COLORS.map((color) => {
                      const selected = (textBackground || TEXT_STORY_COLORS[0]) === color;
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
                          onClick={() => setTextBackground(color)}
                        />
                      );
                    })}
                  </div>
                </div>
                {postFormError ? (
                  <p className="text-sm text-rose-700">{postFormError}</p>
                ) : null}
              </>
            ) : composerMode === 'image' || composerMode === 'video' ? (
              <>
                <textarea
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  rows={3}
                  maxLength={2000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write a caption…"
                />
                <MediaFileField
                  inputKey={composerMode}
                  accept={
                    composerMode === 'image'
                      ? 'image/jpeg,image/png,image/gif'
                      : 'video/mp4'
                  }
                  multiple={composerMode === 'image'}
                  files={files}
                  onChange={(event) => {
                    const next = Array.from(event.target.files || []);
                    setFiles(next);
                    setImageAdjustments(
                      composerMode === 'image'
                        ? next.map((file) => ({
                            key: `${file.name}-${file.size}-${file.lastModified}`,
                            file,
                            zoom: 1,
                            panX: 0,
                            panY: 0,
                          }))
                        : [],
                    );
                  }}
                  kind={composerMode === 'video' ? 'video' : 'image'}
                />
                {composerMode === 'image'
                  ? imageAdjustments.map((item) => (
                      <ImageCropper
                        key={item.key}
                        file={item.file}
                        zoom={item.zoom}
                        panX={item.panX}
                        panY={item.panY}
                        onChange={(next) =>
                          setImageAdjustments((current) =>
                            current.map((entry) =>
                              entry.key === item.key ? { ...entry, ...next } : entry,
                            ),
                          )
                        }
                      />
                    ))
                  : null}
                <p className="text-xs text-slate-500">
                  {composerMode === 'image'
                    ? 'Up to 10 images. Crop each one before posting.'
                    : 'One MP4 video up to 30 seconds and 10 MB.'}
                </p>
                {postFormError ? (
                  <p className="text-sm text-rose-700">{postFormError}</p>
                ) : null}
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

      {status === 'loading' && items.length === 0 ? <PostSkeleton /> : null}
      {status === 'loading' && items.length > 0 ? (
        <p className="text-sm text-slate-500">Loading feed…</p>
      ) : null}

      <div className="space-y-4">
        {items.map((item, index) => {
          const divider =
            index === firstRemainingIndex ? (
              <p className="pt-2 text-center text-sm font-medium text-slate-500">
                More posts and reels from FriendsBook
              </p>
            ) : null;
          if (item.itemType === 'reel' && item.reel) {
            const reel = item.reel;
            return (
              <Fragment key={`reel-${reel.id}`}>
              {divider}
              <ReelCard
                reel={reel}
                currentUserId={user?.id}
                onDelete={(reelId) =>
                  setConfirm({
                    message: 'Delete this reel?',
                    action: () => dispatch(deleteReel(reelId)),
                  })
                }
              />
              </Fragment>
            );
          }

          const share = item.itemType === 'share' ? item.share : null;
          const post = share?.post || item.post;
          if (!post) return null;
          return (
            <Fragment key={`post-${post.id}`}>
            {divider}
            <PostCard
              post={post}
              share={share}
              currentUserId={user?.id}
              comments={commentsByPost[post.id]}
              commentDraft={commentDrafts[post.id] || ''}
              onCommentDraft={(postId, value) =>
                setCommentDrafts((prev) => ({ ...prev, [postId]: value }))
              }
              likePending={likePendingId === post.id}
              sharePending={sharePendingId === post.id}
              commentPending={commentPendingId === post.id}
              highlightCommentId={focusPostId === post.id ? focusCommentId : null}
              onLike={async (postId) => {
                setLikePendingId(postId);
                const result = await dispatch(likePost(postId));
                setLikePendingId(null);
                return result;
              }}
              onShare={async (postId) => {
                setSharePendingId(postId);
                const result = await dispatch(sharePost(postId));
                setSharePendingId(null);
                return result;
              }}
              onDelete={(postId) =>
                setConfirm({
                  message: 'Delete this post?',
                  action: () => dispatch(deletePost(postId)),
                })
              }
              onAddComment={async (postId) => {
                const text = commentDrafts[postId]?.trim();
                if (!text) return null;
                setCommentPendingId(postId);
                const result = await dispatch(addComment({ postId, content: text }));
                setCommentPendingId(null);
                if (addComment.fulfilled.match(result)) {
                  setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
                }
                return result;
              }}
            />
            </Fragment>
          );
        })}
      </div>
      <FeedEnd />
        </>
      )}
      <ConfirmDialog
        message={confirm?.message}
        onCancel={() => setConfirm(null)}
        onOk={() => {
          const action = confirm?.action;
          setConfirm(null);
          action?.();
        }}
      />
    </AppShell>
  );
}

export default AppHomePage;
