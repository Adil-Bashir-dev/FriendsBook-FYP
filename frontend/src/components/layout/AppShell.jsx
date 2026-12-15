import { useEffect, useState } from 'react';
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
import { nameInitials } from '../../utils/nameInitials';

function AppShell({ children }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const viewedUserId = useSelector((state) => state.friends.selectedProfile?.user?.id);
  const totalUnread = useSelector((state) => state.chat.totalUnread);
  const notificationUnread = useSelector((state) => state.notifications.unreadCount);
  const sectionTabClass = (isActive, extra = '') =>
    `${extra}shrink-0 rounded-lg border px-3 py-2 text-sm font-medium ${
      isActive
        ? 'fb-nav-active border-black text-white'
        : 'border-slate-300 text-slate-700'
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
      onReactionUpdate: (payload) =>
        dispatch(reactionUpdated({ ...payload, currentUserId: user?.id })),
      onFeedPostDeleted: (payload) => dispatch(postDeleted(payload)),
      onFeedComment: (payload) => dispatch(commentReceived(payload)),
      onReelEngagement: (payload) =>
        dispatch(reelEngagementUpdated({ ...payload, currentUserId: user?.id })),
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
    <main className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-4">
          <div className="flex justify-center">
            <Link to="/app" className="inline-flex shrink-0 items-center" aria-label="FriendsBook">
              <img
                src="/friendsbook-logo-light.png"
                alt="FriendsBook"
                className="fb-logo fb-logo-light h-24 w-auto sm:h-28"
              />
              <img
                src="/friendsbook-logo-dark.png?v=2"
                alt=""
                className="fb-logo fb-logo-dark h-24 w-auto sm:h-28"
              />
            </Link>
          </div>
          <div className="flex items-center justify-between gap-3">
            {user?.fullName ? (
              <Link
                to={`/users/${user.id}`}
                className="inline-flex min-w-0 items-center gap-3"
              >
                <ProfileImage
                  src={user.profilePicture}
                  className="h-16 w-16 rounded-full object-cover"
                >
                  <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-slate-200 text-xl font-semibold text-slate-700">
                    {nameInitials(user.fullName)}
                  </span>
                </ProfileImage>
                <span className="truncate text-2xl font-bold text-slate-900">{user.fullName}</span>
              </Link>
            ) : (
              <span />
            )}
            <ThemeToggle />
          </div>
          <nav className="flex items-center gap-2 overflow-x-auto px-1 pb-1 pt-3">
            <NavLink
              to="/app"
              end
              className={({ isActive }) => sectionTabClass(isActive)}
            >
              Feed
            </NavLink>
            <NavLink
              to="/friends"
              end
              className={({ isActive }) => sectionTabClass(isActive)}
            >
              Friends
            </NavLink>
            <NavLink
              to="/messages"
              end
              className={({ isActive }) => sectionTabClass(isActive, 'relative ')}
            >
              Messages
              {totalUnread > 0 ? (
                <span className="absolute -right-2 -top-2 z-10 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-semibold leading-none text-white">
                  {totalUnread > 99 ? '99+' : totalUnread}
                </span>
              ) : null}
            </NavLink>
            <NavLink
              to="/marketplace"
              end
              className={({ isActive }) => sectionTabClass(isActive)}
            >
              Marketplace
            </NavLink>
            <NavLink
              to="/notifications"
              end
              className={({ isActive }) => sectionTabClass(isActive, 'relative ')}
            >
              Notifications
              {notificationUnread > 0 ? (
                <span className="absolute -right-2 -top-2 z-10 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-semibold leading-none text-white">
                  {notificationUnread > 99 ? '99+' : notificationUnread}
                </span>
              ) : null}
            </NavLink>
            <button
              type="button"
              onClick={requestLogout}
              className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Logout
            </button>
          </nav>
        </header>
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
