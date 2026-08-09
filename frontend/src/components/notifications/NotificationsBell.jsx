import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
  acceptFriendRequest,
  loadFriends,
  loadRequests,
  rejectFriendRequest,
} from '../../features/friends/friendsSlice';
import {
  clearAllNotifications,
  clearNotificationsMessages,
  loadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  setPanelOpen,
  togglePanel,
} from '../../features/notifications/notificationsSlice';

function isActionableFriendRequest(notification) {
  return (
    notification.type === 'friend_request' &&
    typeof notification.message === 'string' &&
    notification.message.toLowerCase().includes('sent you a friend request') &&
    !!notification.referenceId
  );
}

function NotificationsBell() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const { items, unreadCount, panelOpen, status, error, info } = useSelector(
    (state) => state.notifications,
  );

  useEffect(() => {
    if (!accessToken) return;
    dispatch(loadNotifications());
  }, [accessToken, dispatch]);

  const openPanel = () => {
    dispatch(togglePanel());
    if (!panelOpen) {
      dispatch(clearNotificationsMessages());
      dispatch(loadNotifications());
    }
  };

  const onMarkRead = (notification) => {
    if (!notification.isRead) {
      dispatch(markNotificationRead(notification.id));
    }
  };

  const onOpenItem = (notification) => {
    onMarkRead(notification);
    if (notification.actorId && notification.actorId !== user?.id) {
      dispatch(setPanelOpen(false));
      navigate(`/users/${notification.actorId}`);
    }
  };

  const onAccept = async (notification) => {
    if (!notification.referenceId) return;
    await dispatch(acceptFriendRequest(notification.referenceId));
    onMarkRead(notification);
    dispatch(loadFriends());
    dispatch(loadRequests());
    dispatch(loadNotifications());
  };

  const onDecline = async (notification) => {
    if (!notification.referenceId) return;
    await dispatch(rejectFriendRequest(notification.referenceId));
    onMarkRead(notification);
    dispatch(loadFriends());
    dispatch(loadRequests());
    dispatch(loadNotifications());
  };

  const onClearAll = () => {
    if (window.confirm('Delete all notifications?')) {
      dispatch(clearAllNotifications());
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={openPanel}
        className="relative rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
        aria-label="Notifications"
      >
        Notifications
        {unreadCount > 0 ? (
          <span className="absolute -right-2 -top-2 inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-xs font-semibold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {panelOpen ? (
        <div className="absolute right-0 z-40 mt-2 w-[22rem] max-w-[90vw] rounded-xl bg-white p-3 shadow-lg ring-1 ring-slate-200">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                className="font-medium text-slate-600 hover:text-slate-900"
                onClick={() => dispatch(markAllNotificationsRead())}
              >
                Mark All Read
              </button>
              <button
                type="button"
                className="font-medium text-rose-600 hover:text-rose-700"
                onClick={onClearAll}
              >
                Clear All
              </button>
            </div>
          </div>

          {error ? <p className="mb-2 text-xs text-rose-600">{error}</p> : null}
          {info ? <p className="mb-2 text-xs text-emerald-700">{info}</p> : null}

          {status === 'loading' ? (
            <p className="py-6 text-center text-sm text-slate-500">Loading…</p>
          ) : null}

          {status !== 'loading' && items.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No notifications yet.
            </p>
          ) : null}

          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {items.map((notification) => {
              const actionable = isActionableFriendRequest(notification);
              return (
                <li
                  key={notification.id}
                  className={`rounded-lg border px-3 py-2 ${
                    notification.isRead
                      ? 'border-slate-100 bg-white text-slate-600'
                      : 'border-slate-200 bg-slate-50 font-medium text-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    className="w-full text-left text-sm"
                    onClick={() => onOpenItem(notification)}
                  >
                    {notification.message}
                  </button>
                  {actionable ? (
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        className="rounded bg-slate-900 px-2 py-1 text-xs text-white"
                        onClick={() => onAccept(notification)}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                        onClick={() => onDecline(notification)}
                      >
                        Decline
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export default NotificationsBell;
