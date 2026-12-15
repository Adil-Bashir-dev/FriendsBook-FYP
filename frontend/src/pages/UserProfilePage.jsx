import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CircleMinus,
  CirclePlus,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Lock,
  MessageCircle,
  ShieldCheck,
  Trash2,
  Type,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserX,
  Video,
  X,
} from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import AppShell from '../components/layout/AppShell';
import Toasts from '../components/ui/Toasts';
import PostCard from '../components/posts/PostCard';
import ReelCard from '../components/posts/ReelCard';
import PhotoGrid from '../components/profile/PhotoGrid';
import VisibilityControl from '../components/profile/VisibilityControl';
import EmptyState from '../components/ui/EmptyState';
import { PostSkeleton } from '../components/ui/Skeleton';
import { authUserUpdated } from '../features/auth/authSlice';
import { chatUserUpdated } from '../features/chat/chatSlice';
import { syncCallPeer } from '../features/calls/callSession';
import { withFreshToken } from '../features/marketplace/freshToken';
import {
  addComment,
  deletePost,
  deleteReel,
  likePost,
  feedUserUpdated,
  loadAuthorPosts,
  sharePost,
} from '../features/feed/feedSlice';
import ProfileImage from '../components/ProfileImage';
import { nameInitials } from '../utils/nameInitials';
import { feedApi } from '../services/api';
import {
  cancelFriendRequest,
  clearFriendsMessages,
  followUser,
  friendsUserUpdated,
  loadFollowers,
  loadFollowing,
  loadProfileFriends,
  loadUserProfile,
  rejectFriendRequest,
  acceptFriendRequest,
  sendFriendRequest,
  unfriendUser,
  unfollowUser,
} from '../features/friends/friendsSlice';
import { notificationsUserUpdated } from '../features/notifications/notificationsSlice';
import { storiesUserUpdated } from '../features/stories/storiesSlice';
import { authApi } from '../services/api';

function UserProfilePage() {
  const { id } = useParams();
  const { hash } = useLocation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, refreshToken, user: ownUser } = useSelector((state) => state.auth);
  const signedIn = Boolean(accessToken);
  const {
    selectedProfile,
    followers,
    following,
    profileFriends,
    profileFriendsUserId,
    countsByUser,
    error,
    info,
  } = useSelector((state) => state.friends);
  const { profilePosts, profileStatus, commentsByPost } = useSelector(
    (state) => state.feed,
  );
  const currentUserId = useSelector((state) => state.auth.user?.id);
  const [commentDrafts, setCommentDrafts] = useState({});
  const [likePendingId, setLikePendingId] = useState(null);
  const [sharePendingId, setSharePendingId] = useState(null);
  const [commentPendingId, setCommentPendingId] = useState(null);
  const [listTab, setListTab] = useState(null);
  const [avatarError, setAvatarError] = useState('');
  const [avatarRemoving, setAvatarRemoving] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  /** The image post opened from the photo grid. */
  const [openPhotoId, setOpenPhotoId] = useState(null);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordError, setPasswordError] = useState('');
  const [passwordInfo, setPasswordInfo] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [postFilter, setPostFilter] = useState('all');
  const [authorReels, setAuthorReels] = useState([]);
  const [reelsStatus, setReelsStatus] = useState('idle');
  const [confirm, setConfirm] = useState(null);
  const avatarInputRef = useRef(null);
  const coverInputRef = useRef(null);

  // False until the server has said that this viewer may see the profile.
  const canView =
    selectedProfile?.user?.id === id && selectedProfile.restricted !== true;

  useEffect(() => {
    if (!signedIn) {
      navigate('/login');
      return;
    }
    dispatch(clearFriendsMessages());
    dispatch(loadUserProfile(id));
    setListTab(null);
    setPasswordOpen(false);
    setPostFilter('all');
    setOpenPhotoId(null);
    setAuthorReels([]);
    setReelsStatus('idle');
  }, [signedIn, dispatch, id, navigate]);

  useEffect(() => {
    if (!signedIn || !canView) return;
    dispatch(loadFollowers(id));
    dispatch(loadFollowing(id));
    dispatch(loadProfileFriends(id));
    dispatch(loadAuthorPosts(id));
  }, [signedIn, canView, dispatch, id]);

  useEffect(() => {
    if (hash !== '#posts') return undefined;
    document.getElementById('posts')?.scrollIntoView({ block: 'start' });
    return undefined;
  }, [hash, id, profileStatus]);

  useEffect(() => {
    if (!info) return undefined;
    const timer = window.setTimeout(() => {
      dispatch(clearFriendsMessages());
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [info, dispatch]);

  useEffect(() => {
    if (postFilter !== 'reels' || !accessToken || !canView) return undefined;
    let cancelled = false;
    setReelsStatus('loading');
    feedApi
      .listAuthorReels(id, accessToken)
      .then((data) => {
        if (cancelled) return;
        setAuthorReels(data.reels || []);
        setReelsStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setReelsStatus('ready');
      });
    return () => {
      cancelled = true;
    };
  }, [postFilter, accessToken, id, canView]);

  if (!accessToken) return null;

  if (selectedProfile?.user?.id !== id) {
    return (
      <AppShell title="Profile">
        <p className="text-center text-slate-600">Loading profile…</p>
      </AppShell>
    );
  }

  const { user, relationship } = selectedProfile;
  const restricted = selectedProfile.restricted === true;
  const refresh = async () => {
    const result = await dispatch(loadUserProfile(id));
    if (!loadUserProfile.fulfilled.match(result) || result.payload.restricted) return;
    dispatch(loadFollowers(id));
    dispatch(loadFollowing(id));
    dispatch(loadProfileFriends(id));
  };

  const counts = countsByUser[id] || {};
  const friendCount =
    counts.friendCount ??
    (profileFriendsUserId === id ? profileFriends.length : 0);
  const followerCount = counts.followerCount ?? followers.length;
  const followingCount = counts.followingCount ?? following.length;
  const visibleFriends = profileFriendsUserId === id ? profileFriends : [];
  const followingIds = new Set(following.map((person) => person.id));
  const visiblePosts = profilePosts.filter((post) => {
    if (postFilter === 'text') return (post.mediaType || 'none') === 'none';
    if (postFilter === 'image') return post.mediaType === 'image';
    if (postFilter === 'reels') return false;
    return true;
  });

  // If the opened post is deleted, this falls back to the grid.
  const openPhoto =
    postFilter === 'image' ? visiblePosts.find((post) => post.id === openPhotoId) : null;
  const showPhotoGrid = postFilter === 'image' && !openPhoto && visiblePosts.length > 0;
  const listedPosts = showPhotoGrid ? [] : openPhoto ? [openPhoto] : visiblePosts;

  const applyUser = (nextUser) => {
    const payload = { user: nextUser };
    dispatch(authUserUpdated(payload));
    dispatch(friendsUserUpdated(payload));
    dispatch(feedUserUpdated(payload));
    dispatch(storiesUserUpdated(payload));
    dispatch(chatUserUpdated(payload));
    dispatch(notificationsUserUpdated(payload));
    syncCallPeer(nextUser);
  };

  const onAvatarSelected = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/gif'].includes(file.type)) {
      setAvatarError('Use a JPG, PNG, or GIF image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Image must be 5 MB or smaller.');
      return;
    }
    try {
      const data = await authApi.uploadAvatar(file, accessToken);
      applyUser(data.user);
      setAvatarError('');
    } catch (uploadError) {
      setAvatarError(uploadError.message);
    }
  };

  const changeCover = async (call) => {
    setCoverBusy(true);
    setAvatarError('');
    try {
      const data = await withFreshToken(call, { accessToken, refreshToken, dispatch });
      applyUser(data.user);
    } catch (coverError) {
      setAvatarError(
        coverError?.status
          ? coverError.message
          : 'Could not update your cover photo. Please try again.',
      );
    } finally {
      setCoverBusy(false);
    }
  };

  const onCoverSelected = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/gif'].includes(file.type)) {
      setAvatarError('Use a JPG, PNG, or GIF image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Image must be 5 MB or smaller.');
      return;
    }
    changeCover((token) => authApi.uploadCover(file, token));
  };

  const removeAvatar = async () => {
    setAvatarRemoving(true);
    setAvatarError('');
    try {
      const data = await withFreshToken((token) => authApi.removeAvatar(token), {
        accessToken,
        refreshToken,
        dispatch,
      });
      applyUser(data.user);
    } catch (removeError) {
      setAvatarError(
        removeError?.status
          ? removeError.message
          : 'Could not remove your profile picture. Please try again.',
      );
    } finally {
      setAvatarRemoving(false);
    }
  };

  const onChangePassword = async (event) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordInfo('');
    setPasswordBusy(true);
    try {
      const data = await authApi.changePassword(passwordForm, accessToken);
      setPasswordInfo(data.message || 'Password updated.');
      setPasswordForm({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
    } catch (passwordFailure) {
      setPasswordError(passwordFailure.message);
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <AppShell title={user.fullName}>
      <Toasts>
        <Alert type="error" message={error} />
        <Alert type="success" message={info} />
      </Toasts>

      <section className="relative rounded-2xl bg-white/90 p-6 ring-1 ring-slate-200">
        <div className="fb-cover relative -mx-6 -mt-6 min-h-44 rounded-t-2xl p-5 pb-24 sm:pb-5">
        <ProfileImage
          src={user.coverPhoto}
          className="absolute inset-0 h-full w-full rounded-t-2xl object-cover"
        />
        {relationship.isSelf ? (
          <>
          <Link
            to="/privacy"
            className="relative mb-4 flex w-fit items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:absolute sm:left-5 sm:top-5 sm:z-10 sm:mb-0"
          >
            <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
            See Privacy Policy
          </Link>
          <VisibilityControl
            value={ownUser?.profileVisibility === 'public' ? 'public' : 'private'}
            onChanged={applyUser}
          />
          <div className="absolute bottom-3 right-3 z-10 flex gap-2">
            {user.coverPhoto ? (
              <button
                type="button"
                aria-label="Remove cover photo"
                disabled={coverBusy}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-rose-700 hover:bg-slate-100 disabled:opacity-60"
                onClick={() =>
                  setConfirm({
                    message: 'Remove your cover photo?',
                    action: () => changeCover((token) => authApi.removeCover(token)),
                  })
                }
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              aria-label={user.coverPhoto ? 'Change cover photo' : 'Add cover photo'}
              disabled={coverBusy}
              className="inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 sm:px-2.5"
              onClick={() => coverInputRef.current?.click()}
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">
                {coverBusy ? 'Saving…' : user.coverPhoto ? 'Change cover' : 'Add cover'}
              </span>
            </button>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif"
              className="hidden"
              onChange={onCoverSelected}
            />
          </div>
          </>
        ) : null}
        </div>
        <div className="relative -mt-20 flex flex-col items-center">
          {relationship.isSelf ? (
            <button
              type="button"
              className="fb-avatar-ring"
              aria-label="Change profile picture"
              onClick={() => avatarInputRef.current?.click()}
            >
              <ProfileImage
                src={user.profilePicture}
                className="h-40 w-40 rounded-full object-cover"
              >
                <span className="inline-flex h-40 w-40 items-center justify-center rounded-full bg-slate-200 text-4xl font-semibold text-slate-700">
                  {nameInitials(user.fullName)}
                </span>
              </ProfileImage>
            </button>
          ) : (
            <span className="fb-avatar-ring">
              <ProfileImage
                src={user.profilePicture}
                className="h-40 w-40 rounded-full object-cover"
              >
                <span className="inline-flex h-40 w-40 items-center justify-center rounded-full bg-slate-200 text-4xl font-semibold text-slate-700">
                  {nameInitials(user.fullName)}
                </span>
              </ProfileImage>
            </span>
          )}
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/jpeg,image/png,image/gif"
            className="hidden"
            onChange={onAvatarSelected}
          />
          {relationship.isSelf && user.profilePicture ? (
            <button
              type="button"
              disabled={avatarRemoving}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-slate-100 disabled:opacity-60"
              onClick={() =>
                setConfirm({
                  message: 'Remove your profile picture?',
                  action: removeAvatar,
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {avatarRemoving ? 'Removing…' : 'Remove picture'}
            </button>
          ) : null}
          <h2 className="mt-3 text-center text-2xl font-bold text-slate-900">{user.fullName}</h2>
          <p className="mt-1 text-center text-base font-bold text-indigo-600">{user.email}</p>
        </div>
        {avatarError ? <p className="mt-2 text-sm text-rose-600">{avatarError}</p> : null}
        {user.bio ? <p className="mt-3 text-slate-700">{user.bio}</p> : null}

        {restricted ? null : (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { key: 'friends', count: friendCount, label: 'Friends', Icon: Users, tone: 'text-indigo-600' },
            { key: 'followers', count: followerCount, label: 'Followers', Icon: UserPlus, tone: 'text-emerald-600' },
            { key: 'following', count: followingCount, label: 'Following', Icon: UserCheck, tone: 'text-sky-600' },
          ].map(({ key, count, label, Icon, tone }) => {
            const active = listTab === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                className={`inline-flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-3 text-sm shadow-sm ${
                  active
                    ? 'border-transparent bg-slate-900 font-medium text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
                onClick={() => setListTab((current) => (current === key ? null : key))}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : tone}`} />
                <span className="text-base font-semibold leading-none">{count}</span>
                <span className="text-xs font-medium">{label}</span>
              </button>
            );
          })}
        </div>
        )}

        {!relationship.isSelf ? (
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {relationship.isFriend ? (
              <>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                  onClick={() =>
                    setConfirm({
                      message: `Unfriend ${user.fullName}?`,
                      action: async () => {
                        await dispatch(unfriendUser(user.id));
                        refresh();
                      },
                    })
                  }
                >
                  <UserMinus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Unfriend
                </button>
              </>
            ) : relationship.pendingOutgoing ? (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                onClick={async () => {
                  await dispatch(
                    cancelFriendRequest(relationship.pendingOutgoing.id),
                  );
                  refresh();
                }}
              >
                <UserX className="h-4 w-4 shrink-0" aria-hidden="true" />
                Cancel Request
              </button>
            ) : relationship.pendingIncoming ? (
              <>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"
                  onClick={async () => {
                    await dispatch(
                      acceptFriendRequest(relationship.pendingIncoming.id),
                    );
                    refresh();
                  }}
                >
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Accept Request
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                  onClick={async () => {
                    await dispatch(
                      rejectFriendRequest(relationship.pendingIncoming.id),
                    );
                    refresh();
                  }}
                >
                  <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Decline
                </button>
              </>
            ) : (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"
                onClick={async () => {
                  await dispatch(sendFriendRequest(user.id));
                  refresh();
                }}
              >
                <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                Add Friend
              </button>
            )}

            {relationship.isFollowing ? (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                onClick={async () => {
                  await dispatch(unfollowUser(user.id));
                  refresh();
                }}
              >
                <CircleMinus className="h-4 w-4 shrink-0" aria-hidden="true" />
                Unfollow
              </button>
            ) : restricted ? null : (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                onClick={async () => {
                  await dispatch(followUser(user.id));
                  refresh();
                }}
              >
                <CirclePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                Follow
              </button>
            )}
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"
              onClick={() => navigate(`/messages?friend=${user.id}`)}
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Message
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <button
              type="button"
              aria-expanded={passwordOpen}
              className={`mx-auto flex w-fit items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium shadow-sm ${
                passwordOpen
                  ? 'border-transparent bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
              onClick={() => setPasswordOpen((open) => !open)}
            >
              <KeyRound className={`h-4 w-4 shrink-0 ${passwordOpen ? 'text-white' : 'text-indigo-600'}`} />
              Update password
            </button>
            {passwordOpen ? (
            <form className="mx-auto max-w-sm space-y-2" onSubmit={onChangePassword}>
              <Alert type="error" message={passwordError} />
              <Alert type="success" message={passwordInfo} />
              <input
                type="password"
                autoComplete="current-password"
                placeholder="Current password"
                value={passwordForm.currentPassword}
                onChange={(event) =>
                  setPasswordForm((current) => ({
                    ...current,
                    currentPassword: event.target.value,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                autoComplete="new-password"
                placeholder="New password"
                value={passwordForm.newPassword}
                onChange={(event) =>
                  setPasswordForm((current) => ({
                    ...current,
                    newPassword: event.target.value,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Confirm new password"
                value={passwordForm.confirmPassword}
                onChange={(event) =>
                  setPasswordForm((current) => ({
                    ...current,
                    confirmPassword: event.target.value,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={passwordBusy}
                className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {passwordBusy ? 'Updating…' : 'Update password'}
              </button>
            </form>
            ) : null}
          </div>
        )}
      </section>

      {restricted ? (
        <section className="rounded-2xl bg-white/90 p-8 text-center ring-1 ring-slate-200">
          <Lock className="mx-auto h-8 w-8 text-slate-600" aria-hidden="true" />
          <h3 className="mt-3 text-lg font-semibold text-slate-900">This profile is private</h3>
          <p className="mt-1 text-sm text-slate-600">
            Only accepted friends and followers can see this profile and its posts.
          </p>
        </section>
      ) : null}

      {listTab && !restricted ? (
        <section className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200">
          <h3 className="mb-3 text-lg font-semibold text-slate-900">
            {listTab === 'friends' ? 'Friends' : listTab === 'followers' ? 'Followers' : 'Following'}
          </h3>
          <ul className="space-y-2">
            {(listTab === 'friends'
              ? visibleFriends
              : listTab === 'followers'
                ? followers
                : following
            ).length === 0 ? (
              <li className="text-sm text-slate-500">No {listTab} yet.</li>
            ) : (
              (listTab === 'friends'
                ? visibleFriends
                : listTab === 'followers'
                  ? followers
                  : following
              ).map((person) => (
                <li
                  key={person.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 transition hover:bg-slate-100 hover:shadow-md"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <ProfileImage
                      src={person.profilePicture}
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                    >
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
                        {nameInitials(person.fullName)}
                      </span>
                    </ProfileImage>
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">{person.fullName}</p>
                      <p className="text-xs text-slate-500">{person.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {relationship.isSelf && listTab === 'friends' ? (
                      <button
                        type="button"
                        className="text-sm font-medium text-slate-800"
                        onClick={() =>
                          setConfirm({
                            message: `Unfriend ${person.fullName}?`,
                            action: async () => {
                              await dispatch(unfriendUser(person.id));
                              refresh();
                            },
                          })
                        }
                      >
                        Unfriend
                      </button>
                    ) : null}
                    {relationship.isSelf &&
                    (listTab === 'following' ||
                      (listTab === 'followers' && followingIds.has(person.id))) ? (
                      <button
                        type="button"
                        className="text-sm font-medium text-slate-800"
                        onClick={async () => {
                          await dispatch(unfollowUser(person.id));
                          refresh();
                        }}
                      >
                        Unfollow
                      </button>
                    ) : null}
                    {relationship.isSelf &&
                    listTab === 'followers' &&
                    !followingIds.has(person.id) ? (
                      <button
                        type="button"
                        className="text-sm font-medium text-slate-800"
                        onClick={async () => {
                          await dispatch(followUser(person.id));
                          refresh();
                        }}
                      >
                        Follow
                      </button>
                    ) : null}
                    <Link
                      to={`/users/${person.id}`}
                      className="text-sm font-medium text-slate-800 underline"
                    >
                      Profile
                    </Link>
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>
      ) : null}

      {restricted ? null : (
      <section id="posts" className="scroll-mt-24 space-y-4 sm:scroll-mt-36">
        <h3 className="text-lg font-semibold text-slate-900">Posts</h3>
        <div className="grid grid-cols-4 gap-2">
          {[
            { value: 'all', label: 'All', Icon: LayoutGrid, tone: 'text-slate-600' },
            { value: 'text', label: 'Text', Icon: Type, tone: 'text-indigo-600' },
            { value: 'image', label: 'Image', Icon: ImageIcon, tone: 'text-emerald-600' },
            { value: 'reels', label: 'Reels', Icon: Video, tone: 'text-sky-600' },
          ].map(({ value, label, Icon, tone }) => {
            const active = postFilter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium ${
                  active
                    ? 'border-transparent bg-slate-900 text-white'
                    : 'border-slate-300 text-slate-700'
                }`}
                onClick={() => {
                  setPostFilter(value);
                  setOpenPhotoId(null);
                }}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : tone}`} />
                {label}
              </button>
            );
          })}
        </div>
        {profileStatus === 'loading' ||
        (postFilter === 'reels' && reelsStatus === 'loading') ? (
          visiblePosts.length === 0 ? (
            <PostSkeleton />
          ) : (
            <p className="text-sm text-slate-500">Loading posts…</p>
          )
        ) : null}
        {(postFilter === 'reels'
          ? reelsStatus === 'ready' &&
            profileStatus !== 'loading' &&
            authorReels.length === 0 &&
            visiblePosts.length === 0
          : profileStatus === 'succeeded' && visiblePosts.length === 0) ? (
          <div className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-200">
            <EmptyState
              icon={LayoutGrid}
              title="No posts yet"
              text={
                relationship.isSelf
                  ? 'What you share will show up here.'
                  : `${user.fullName} has not shared anything here yet.`
              }
            />
          </div>
        ) : null}
        {showPhotoGrid ? (
          <PhotoGrid posts={visiblePosts} accessToken={accessToken} onOpen={setOpenPhotoId} />
        ) : null}
        {openPhoto ? (
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            onClick={() => setOpenPhotoId(null)}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All photos
          </button>
        ) : null}
        {listedPosts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            currentUserId={currentUserId}
            comments={commentsByPost[post.id]}
            commentDraft={commentDrafts[post.id] || ''}
            onCommentDraft={(postId, value) =>
              setCommentDrafts((prev) => ({ ...prev, [postId]: value }))
            }
            likePending={likePendingId === post.id}
            sharePending={sharePendingId === post.id}
            commentPending={commentPendingId === post.id}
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
        ))}
        {postFilter === 'reels'
          ? authorReels.map((reel) => (
              <ReelCard
                key={`reel-${reel.id}`}
                reel={reel}
                currentUserId={currentUserId}
                onDelete={(reelId) =>
                  setConfirm({
                    message: 'Delete this reel?',
                    action: () => {
                      dispatch(deleteReel(reelId));
                      setAuthorReels((current) =>
                        current.filter((item) => item.id !== reelId),
                      );
                    },
                  })
                }
              />
            ))
          : null}
      </section>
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

export default UserProfilePage;
