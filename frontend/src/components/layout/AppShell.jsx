import { useEffect, useState } from 'react';
import { Bell, House, LogOut, MessageCircle, Store, Users } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { authUserUpdated, logoutUser } from '../../features/auth/authSlice';
import { chatUserUpdated, conversationHiddenForUser } from '../../features/chat/chatSlice';
import {
  chatMessageDeleted,
  chatMessageReceived,
  chatMessageUpdated,
  chatStatusReceived,
  chatSyncReceived,
  loadConversationIfMissing,
  loadConversations,
  presenceSnapshot,
  presenceUpdated,
  resetChatState,
  typingUpdated,
} from '../../features/chat/chatSlice';
import { marketplaceLive, resetMarketplaceState } from '../../features/marketplace/marketplaceSlice';
import {
  commentReceived,
  feedItemReceived,
  feedUserUpdated,
  loadFeed,
  moderationUpdated,
  postDeleted,
  profileVisibilityChanged,
  reactionUpdated,
  reelCommentReceived,
  reelDeleted,
  reelEngagementUpdated,
} from '../../features/feed/feedSlice';
import {
  friendRemoved,
  friendsUserUpdated,
  loadFollowers,
  loadFollowing,
  loadFriends,
  loadProfileFriends,
  loadRequests,
  loadUserProfile,
  socialCountsUpdated,
} from '../../features/friends/friendsSlice';
import {
  friendRequestNotificationHandled,
  notificationsUserUpdated,
  loadNotifications,
  friendshipNotificationsRemoved,
  notificationReceived,
  resetNotificationsState,
} from '../../features/notifications/notificationsSlice';
import {
  storiesAccessRevoked,
  storiesUserUpdated,
  storyDeleted,
  storyLiked,
  loadStories,
  storyReceived,
  storyViewUpdated,
} from '../../features/stories/storiesSlice';
import {
  connectAppSocket,
  disconnectAppSocket,
  getAppSocket,
} from '../../services/socket';
import CallOverlay from '../../features/calls/CallOverlay';
import {
  cancelOutgoingCall,
  declineIncomingCall,
  endActiveCall,
  getCallState,
  syncCallPeer,
  handleCallAccepted,
  handleCallEnded,
  handleCallMute,
  handleCallSignal,
  handleIncomingCall,
  leaveCallBeforeLogout,
  reconcileCallAfterConnect,
} from '../../features/calls/callSession';
import StoryViewer from '../stories/StoryViewer';
import SuspensionDialog from './SuspensionDialog';
import ThemeToggle from '../theme/ThemeToggle';
import ProfileImage from '../ProfileImage';
import { floatHearts, floatReaction } from '../../utils/floatingHearts';
import { nameInitials } from '../../utils/nameInitials';

const SECTIONS = [
  { to: '/app', label: 'Feed', Icon: House },
  { to: '/friends', label: 'Friends', Icon: Users },
  { to: '/messages', label: 'Messages', Icon: MessageCircle },
  { to: '/marketplace', label: 'Marketplace', Icon: Store },
  { to: '/notifications', label: 'Notifications', Icon: Bell },
];

function AppShell({ children }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const viewedUserId = useSelector((state) => state.friends.selectedProfile?.user?.id);
  const totalUnread = useSelector((state) => state.chat.totalUnread);
  const notificationUnread = useSelector((state) => state.notifications.unreadCount);
  // A bottom bar on phones, a row of tabs under the logo from the sm breakpoint up.
  const sectionTabClass = (isActive) =>
    `relative flex min-w-0 flex-1 flex-col items-center gap-0.5 whitespace-nowrap rounded-xl border px-0.5 py-1.5 text-[10px] font-medium sm:flex-none sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm ${
      isActive
        ? 'fb-nav-active border-black text-white'
        : 'border-transparent text-slate-700 hover:bg-slate-100 sm:border-[var(--fb-border)]'
    }`;
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  // Set when moderation suspends this account; cleared only by signing out.
  const [suspensionNotice, setSuspensionNotice] = useState(null);

  useEffect(() => {
    if (!accessToken) return undefined;
    dispatch(loadConversations());
    dispatch(loadNotifications());
    return undefined;
  }, [accessToken, dispatch]);

  useEffect(() => {
    if (!accessToken) {
      disconnectAppSocket();
      return undefined;
    }

    connectAppSocket(accessToken, {
      onNotificationNew: (payload) => {
        dispatch(notificationReceived(payload));
        if (payload?.type === 'friend_request' || payload?.type === 'friend_accept') {
          dispatch(loadRequests());
        }
      },
      onNotificationHandled: (payload) => {
        dispatch(friendRequestNotificationHandled(payload));
        dispatch(loadRequests());
      },
      onFeedNew: (payload) => dispatch(feedItemReceived(payload)),
      onReactionUpdate: (payload) => {
        dispatch(reactionUpdated({ ...payload, currentUserId: user?.id }));
        if (payload?.reactedBy && payload.authorId === user?.id) floatReaction(payload.reaction);
      },
      onFeedPostDeleted: (payload) => dispatch(postDeleted(payload)),
      onFeedComment: (payload) => dispatch(commentReceived(payload)),
      onReelEngagement: (payload) => {
        dispatch(reelEngagementUpdated({ ...payload, currentUserId: user?.id }));
        if (payload?.likedBy && payload.authorId === user?.id) floatHearts();
      },
      onReelComment: (payload) => dispatch(reelCommentReceived(payload)),
      onReelDeleted: (payload) => dispatch(reelDeleted(payload)),
      onStoryNew: (payload) =>
        dispatch(storyReceived({ ...payload, currentUserId: user?.id })),
      onStoryView: (payload) => dispatch(storyViewUpdated(payload)),
      onStoryLike: (payload) =>
        dispatch(storyLiked({ ...payload, currentUserId: user?.id })),
      onStoryDeleted: (payload) => dispatch(storyDeleted(payload)),
      onModerationUpdate: (payload) => {
        if (payload?.contentType === 'story') {
          if (payload.status === 'rejected') dispatch(storyDeleted({ storyId: payload.contentId }));
          else dispatch(loadStories('silent'));
        } else if (payload?.status === 'published') {
          dispatch(loadFeed());
        }
        dispatch(moderationUpdated(payload));
      },
      onAccountSuspended: (payload) => {
        // The server closes this socket; stop here and let the user read the popup first.
        disconnectAppSocket();
        setSuspensionNotice((current) => current || payload || {});
      },
      onFriendRemoved: (payload) => {
        const otherId =
          payload?.userId === user?.id ? payload?.otherUserId : payload?.userId;
        if (!otherId || otherId === user?.id) return;
        const call = getCallState();
        if (call.peer?.id === otherId) {
          if (call.phase === 'calling') cancelOutgoingCall();
          else if (call.phase === 'ringing') declineIncomingCall();
          else if (call.phase === 'connected') endActiveCall();
        }
        dispatch(friendRemoved(otherId));
        dispatch(storiesAccessRevoked(otherId));
        dispatch(conversationHiddenForUser(otherId));
        dispatch(friendshipNotificationsRemoved(otherId));
        dispatch(loadStories());
        dispatch(loadConversations());
        dispatch(loadNotifications());
        dispatch(loadFriends());
        if (viewedUserId === otherId) dispatch(loadUserProfile(otherId));
      },
      onUserUpdated: (payload) => {
        const next = payload?.user;
        if (!next?.id) return;
        dispatch(authUserUpdated(payload));
        dispatch(friendsUserUpdated(payload));
        dispatch(feedUserUpdated(payload));
        dispatch(storiesUserUpdated(payload));
        dispatch(chatUserUpdated(payload));
        dispatch(notificationsUserUpdated(payload));
        syncCallPeer(next);
      },
      onProfileVisibility: (payload) => {
        if (!payload?.userId) return;
        dispatch(profileVisibilityChanged(payload));
        if (payload.userId === viewedUserId) dispatch(loadUserProfile(viewedUserId));
      },
      onSocialUpdated: (payload) => {
        if (!payload?.userId) return;
        dispatch(socialCountsUpdated(payload));
        if (payload.userId === viewedUserId) {
          dispatch(loadFollowers(viewedUserId));
          dispatch(loadFollowing(viewedUserId));
          dispatch(loadProfileFriends(viewedUserId));
        }
        if (payload.userId === user?.id) {
          dispatch(loadFriends());
          dispatch(loadRequests());
        }
      },
      onChatMessage: (payload) => {
        dispatch(
          chatMessageReceived({
            ...payload,
            currentUserId: user?.id,
          }),
        );
        dispatch(loadConversationIfMissing(payload?.conversationId));
      },
      onChatMessageUpdated: (payload) => dispatch(chatMessageUpdated(payload)),
      onChatMessageDeleted: (payload) =>
        dispatch(
          chatMessageDeleted({
            ...payload,
            currentUserId: user?.id,
          }),
        ),
      onChatStatus: (payload) => dispatch(chatStatusReceived(payload)),
      onChatTyping: (payload) => dispatch(typingUpdated(payload)),
      onPresenceUpdate: (payload) => dispatch(presenceUpdated(payload)),
      onPresenceSnapshot: (payload) => dispatch(presenceSnapshot(payload)),
      onMarketplaceUpdate: (payload) =>
        dispatch(marketplaceLive({
          ...payload,
          at: Date.now(),
          currentUserId: user?.id,
        })),
      onCallIncoming: (payload) => handleIncomingCall(payload),
      onCallAccepted: (payload) => handleCallAccepted(payload),
      onCallEnded: (payload) => handleCallEnded(payload),
      onCallSignal: (payload) => handleCallSignal(payload),
      onCallMute: (payload) => handleCallMute(payload),
      onSocketConnect: (socket) => {
        reconcileCallAfterConnect(socket);
        dispatch(loadStories('silent'));
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        socket.emit('chat:reconnect-sync', { since }, (response) => {
          if (response?.ok) dispatch(chatSyncReceived(response));
        });
        dispatch(marketplaceLive({ type: 'resync', at: Date.now() }));
        dispatch(loadRequests());
      },
    });

    return () => {
      getAppSocket()?.emit('chat:active', { conversationId: null });
    };
  }, [accessToken, dispatch, user?.id, viewedUserId]);

  useEffect(() => {
    if (!confirmLogout) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !loggingOut) setConfirmLogout(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmLogout, loggingOut]);

  const onLogout = async () => {
    leaveCallBeforeLogout();
    disconnectAppSocket();
    dispatch(resetNotificationsState());
    dispatch(resetChatState());
    dispatch(resetMarketplaceState());
    await dispatch(logoutUser());
    navigate('/login');
  };

  const requestLogout = () => {
    if (loggingOut || confirmLogout) return;
    setConfirmLogout(true);
  };

  const cancelLogout = () => {
    if (loggingOut) return;
    setConfirmLogout(false);
  };

  const confirmLogoutNow = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await onLogout();
  };

  if (!accessToken) return null;

  return (
    <main className="min-h-screen pb-24 sm:pb-8">
      {/* No transform, filter or backdrop-filter here: it would trap the fixed phone menu inside. */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4">
          <div className="flex h-16 items-center gap-3">
            <Link to="/app" className="inline-flex shrink-0 items-center" aria-label="FriendsBook">
              <img
                src="/friendsbook-logo-light.png"
                alt="FriendsBook"
                className="fb-logo fb-logo-light h-12 w-auto"
              />
              <img
                src="/friendsbook-logo-dark.png?v=2"
                alt=""
                className="fb-logo fb-logo-dark h-12 w-auto"
              />
            </Link>
            <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
              {user?.fullName ? (
                <Link
                  to={`/users/${user.id}`}
                  className="inline-flex min-w-0 items-center gap-2"
                >
                  <ProfileImage
                    src={user.profilePicture}
                    className="h-9 w-9 shrink-0 rounded-full object-cover"
                  >
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700">
                      {nameInitials(user.fullName)}
                    </span>
                  </ProfileImage>
                  <span className="truncate text-sm font-semibold text-slate-900">{user.fullName}</span>
                </Link>
              ) : null}
              <span className="shrink-0">
                <ThemeToggle />
              </span>
              <button
                type="button"
                aria-label="Logout"
                onClick={requestLogout}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 flex border-t border-slate-200 bg-white px-1 pb-1.5 pt-2 sm:static sm:gap-1.5 sm:border-0 sm:p-0 sm:pb-3"
          >
            {SECTIONS.map(({ to, label, Icon }) => {
              const unread =
                to === '/messages'
                  ? totalUnread
                  : to === '/notifications'
                    ? notificationUnread
                    : 0;
              return (
                <NavLink key={to} to={to} end className={({ isActive }) => sectionTabClass(isActive)}>
                  <Icon className="h-5 w-5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
                  {label}
                  {unread > 0 ? (
                    <span className="absolute -top-1 left-1/2 z-10 ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-semibold leading-none text-white sm:-right-2 sm:-top-2 sm:left-auto sm:ml-0">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-3xl space-y-6 px-4 pt-6">
        {children}
      </div>
      <CallOverlay />
      <StoryViewer />
      {suspensionNotice ? (
        <SuspensionDialog
          notice={suspensionNotice}
          busy={loggingOut}
          onConfirm={async () => {
            if (loggingOut) return;
            setLoggingOut(true);
            await onLogout();
          }}
        />
      ) : null}

      {confirmLogout ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={cancelLogout}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="logout-confirm-title" className="text-base font-semibold text-slate-900">
              Are you sure you want to logout?
            </h2>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-60"
                disabled={loggingOut}
                onClick={cancelLogout}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                disabled={loggingOut}
                onClick={confirmLogoutNow}
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

export default AppShell;
