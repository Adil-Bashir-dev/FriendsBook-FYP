import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { logoutUser } from '../../features/auth/authSlice';
import {
  chatMessageReceived,
  chatStatusReceived,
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
import NotificationsBell from '../notifications/NotificationsBell';
import StoryViewer from '../stories/StoryViewer';

function AppShell({ title, children }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const totalUnread = useSelector((state) => state.chat.totalUnread);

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
      onChatMessage: (payload) =>
        dispatch(
          chatMessageReceived({
            ...payload,
            currentUserId: user?.id,
          }),
        ),
      onChatStatus: (payload) => dispatch(chatStatusReceived(payload)),
      onChatTyping: (payload) => dispatch(typingUpdated(payload)),
      onPresenceUpdate: (payload) => dispatch(presenceUpdated(payload)),
      onSocketConnect: (socket) => {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        socket.emit('chat:reconnect-sync', { since });
      },
    });

    return () => {
      getAppSocket()?.emit('chat:active', { conversationId: null });
      disconnectAppSocket();
    };
  }, [accessToken, dispatch, user?.id]);

  const onLogout = async () => {
    disconnectAppSocket();
    dispatch(resetNotificationsState());
    dispatch(resetChatState());
    dispatch(resetMarketplaceState());
    await dispatch(logoutUser());
    navigate('/login');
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
                <span className="absolute -right-1 -top-1 rounded-full bg-rose-500 px-1.5 text-[10px] text-white">
                  {totalUnread}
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
              onClick={onLogout}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Logout
            </button>
          </nav>
        </header>
        {children}
      </div>
      <StoryViewer />
    </main>
  );
}

export default AppShell;
