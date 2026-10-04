import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { logoutUser } from '../../features/auth/authSlice';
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
import { resetMarketplaceState } from '../../features/marketplace/marketplaceSlice';
import {
  feedItemReceived,
  reactionUpdated,
} from '../../features/feed/feedSlice';
import {
  friendRequestNotificationHandled,
  notificationReceived,
  resetNotificationsState,
} from '../../features/notifications/notificationsSlice';
import {
  storyDeleted,
  storyLiked,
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
  handleCallAccepted,
  handleCallEnded,
  handleCallMute,
  handleCallSignal,
  handleIncomingCall,
  leaveCallBeforeLogout,
  reconcileCallAfterConnect,
} from '../../features/calls/callSession';
import NotificationsBell from '../notifications/NotificationsBell';
import StoryViewer from '../stories/StoryViewer';

function AppShell({ title, children }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const totalUnread = useSelector((state) => state.chat.totalUnread);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!accessToken) return undefined;
    dispatch(loadConversations());
    return undefined;
  }, [accessToken, dispatch]);

  useEffect(() => {
    if (!accessToken) {
      disconnectAppSocket();
      return undefined;
    }

    connectAppSocket(accessToken, {
      onNotificationNew: (payload) => dispatch(notificationReceived(payload)),
      onNotificationHandled: (payload) =>
        dispatch(friendRequestNotificationHandled(payload)),
      onFeedNew: (payload) => dispatch(feedItemReceived(payload)),
      onReactionUpdate: (payload) => dispatch(reactionUpdated(payload)),
      onStoryNew: (payload) =>
        dispatch(storyReceived({ ...payload, currentUserId: user?.id })),
      onStoryView: (payload) => dispatch(storyViewUpdated(payload)),
      onStoryLike: (payload) =>
        dispatch(storyLiked({ ...payload, currentUserId: user?.id })),
      onStoryDeleted: (payload) => dispatch(storyDeleted(payload)),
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
      onCallIncoming: (payload) => handleIncomingCall(payload),
      onCallAccepted: (payload) => handleCallAccepted(payload),
      onCallEnded: (payload) => handleCallEnded(payload),
      onCallSignal: (payload) => handleCallSignal(payload),
      onCallMute: (payload) => handleCallMute(payload),
      onSocketConnect: (socket) => {
        reconcileCallAfterConnect(socket);
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        socket.emit('chat:reconnect-sync', { since }, (response) => {
          if (response?.ok) dispatch(chatSyncReceived(response));
        });
      },
    });

    return () => {
      getAppSocket()?.emit('chat:active', { conversationId: null });
    };
  }, [accessToken, dispatch, user?.id]);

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
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
              FriendsBook
            </p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">{title}</h1>
            {user?.fullName ? (
              <p className="mt-1 text-sm text-slate-500">Signed in as {user.fullName}</p>
            ) : null}
          </div>
          <nav className="flex flex-wrap items-center gap-2">
            <Link
              to="/app"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Feed
            </Link>
            <Link
              to="/friends"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Friends
            </Link>
            <Link
              to="/messages"
              className="relative rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Messages
              {totalUnread > 0 ? (
                <span className="absolute -right-2 -top-2 inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-xs font-semibold text-white">
                  {totalUnread > 99 ? '99+' : totalUnread}
                </span>
              ) : null}
            </Link>
            <Link
              to="/marketplace"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Marketplace
            </Link>
            <NotificationsBell />
            <button
              type="button"
              onClick={requestLogout}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Logout
            </button>
          </nav>
        </header>
        {children}
      </div>
      <CallOverlay />
      <StoryViewer />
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
