import { useEffect, useRef, useState } from 'react';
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
  friendRequestNotificationHandled,
  loadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  markStoryNotificationUnavailable,
} from '../../features/notifications/notificationsSlice';
import { openLikedStory } from '../../features/stories/storiesSlice';
import ConfirmDialog from '../ConfirmDialog';
import { nameInitials } from '../../utils/nameInitials';
import { formatTimestamp } from '../../utils/time';

function isActionableFriendRequest(notification) {
  return (
    notification.type === 'friend_request' &&
    typeof notification.message === 'string' &&
    notification.message.toLowerCase().includes('sent you a friend request') &&
    !!notification.referenceId &&
    !notification.isHandled
  );
}

function isStoryLike(notification) {
  return (
    notification?.type === 'like' &&
    typeof notification.message === 'string' &&
    notification.message.toLowerCase().includes('liked your story')
  );
}

function notificationIsEmphasized(notification) {
  if (isStoryLike(notification)) return notification.storyAvailable !== false;
  return !notification.isRead;
}

function requestAlreadySettled(message) {
  const text = String(message || '').toLowerCase();
  return (
    text.includes('not found') ||
    text.includes('not pending') ||
    text.includes('expired') ||
    text.includes('already')
  );
}

function NotificationsBell() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const { items, unreadCount, status, error, info } = useSelector(
    (state) => state.notifications,
  );
  const [requestPopup, setRequestPopup] = useState(null);
  const [popupBusy, setPopupBusy] = useState(false);
  const [popupError, setPopupError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const unreadOnOpen = useRef(unreadCount);
  unreadOnOpen.current = unreadCount;

  useEffect(() => {
    if (!accessToken) return undefined;
    dispatch(clearNotificationsMessages());
    const refresh = async () => {
      if (unreadOnOpen.current > 0) {
        const marked = await dispatch(markAllNotificationsRead({ silent: true }));
        if (markAllNotificationsRead.rejected.match(marked)) {
          dispatch(loadNotifications());
          return;
        }
      }
      dispatch(loadNotifications());
    };
    refresh();
    return undefined;
  }, [accessToken, dispatch]);

  useEffect(() => {
    if (!requestPopup) return;
    const current = items.find((item) => item.id === requestPopup.id);
    if (!current || !isActionableFriendRequest(current)) {
      setRequestPopup(null);
      setPopupBusy(false);
      setPopupError('');
    }
  }, [items, requestPopup]);

  const onMarkRead = (notification) => {
    if (!notification.isRead) {
      dispatch(markNotificationRead(notification.id));
    }
  };

  const onOpenItem = async (notification) => {
    if (isStoryLike(notification)) {
      if (notification.storyAvailable === false || !notification.referenceId) return;
      const result = await dispatch(openLikedStory(notification.referenceId));
      if (openLikedStory.rejected.match(result)) {
        dispatch(markStoryNotificationUnavailable(notification.referenceId));
        return;
      }
      return;
    }
    if (isActionableFriendRequest(notification)) {
      onMarkRead(notification);
      setPopupError('');
      setPopupBusy(false);
      setRequestPopup(notification);
      return;
    }
    onMarkRead(notification);
    if (
      ['like', 'comment', 'share'].includes(notification.type) &&
      notification.referenceId &&
      !isStoryLike(notification)
    ) {
      const params = new URLSearchParams({ post: notification.referenceId });
      if (notification.type === 'comment') {
        params.set('focus', 'comments');
        if (notification.contextId) params.set('comment', notification.contextId);
      }
      navigate(`/app?${params.toString()}`);
      return;
    }
    if (
      notification.type === 'order' &&
      notification.referenceId
    ) {
      navigate(`/marketplace?order=${notification.referenceId}`);
      return;
    }
    if (notification.actorId && notification.actorId !== user?.id) {
      navigate(`/users/${notification.actorId}`);
    }
  };

  const closePopup = () => {
    setRequestPopup(null);
    setPopupBusy(false);
    setPopupError('');
  };

  const onRespond = async (action) => {
    if (!requestPopup?.referenceId || popupBusy) return;
    setPopupBusy(true);
    setPopupError('');
    const result = await dispatch(action(requestPopup.referenceId));
    const rejected =
      acceptFriendRequest.rejected.match(result) ||
      rejectFriendRequest.rejected.match(result);
    if (rejected) {
      const message = result.payload || 'Could not update this request.';
      if (requestAlreadySettled(message)) {
        dispatch(
          friendRequestNotificationHandled({
            id: requestPopup.id,
            referenceId: requestPopup.referenceId,
          }),
        );
        closePopup();
        dispatch(loadFriends());
        dispatch(loadRequests());
        dispatch(loadNotifications());
        return;
      }
      setPopupError(String(message));
      setPopupBusy(false);
      return;
    }
    closePopup();
    dispatch(loadFriends());
    dispatch(loadRequests());
    dispatch(loadNotifications());
  };

  const onClearAll = () => {
    setConfirm({
      message: 'Delete all notifications?',
      action: () => dispatch(clearAllNotifications()),
    });
  };

  return (
    <section className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-200">
      <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">Notifications</h2>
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

          <ul className="space-y-2">
            {items.map((notification) => {
              const actionable = isActionableFriendRequest(notification);
              const emphasized = notificationIsEmphasized(notification);
              const actorName = notification.actor?.fullName || '';
              const createdLabel = formatTimestamp(notification.createdAt);
              return (
                <li
                  key={notification.id}
                  className={`rounded-lg border px-3 py-2 transition hover:bg-slate-100 hover:shadow-md ${
                    emphasized
                      ? 'border-slate-200 bg-slate-50 font-medium text-slate-900'
                      : 'border-slate-100 bg-white font-normal text-slate-600'
                  }`}
                >
                  <button
                    type="button"
                    className="flex w-full items-start gap-2 text-left text-sm"
                    onClick={() => onOpenItem(notification)}
                  >
                    {notification.actor?.profilePicture ? (
                      <img
                        src={notification.actor.profilePicture}
                        alt=""
                        className="mt-0.5 h-8 w-8 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
                        {nameInitials(actorName) || '?'}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className={emphasized ? 'font-semibold' : 'font-normal'}>
                        {notification.message}
                      </span>
                      {createdLabel ? (
                        <span className="mt-1 block text-xs font-normal text-slate-500">
                          {createdLabel}
                        </span>
                      ) : null}
                      {actionable ? (
                        <span className="mt-1 block text-xs font-medium text-slate-500">
                          Open to accept or decline
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
      </div>

      {requestPopup ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="friend-request-title"
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
          >
            <h2 id="friend-request-title" className="text-base font-semibold text-slate-900">
              Friend request
            </h2>
            <p className="mt-2 text-sm text-slate-700">{requestPopup.message}</p>
            {popupError ? (
              <p className="mt-3 text-sm text-rose-600">{popupError}</p>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-60"
                disabled={popupBusy}
                onClick={closePopup}
              >
                Close
              </button>
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-60"
                disabled={popupBusy}
                onClick={() => onRespond(rejectFriendRequest)}
              >
                {popupBusy ? 'Saving…' : 'Decline'}
              </button>
              <button
                type="button"
                className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                disabled={popupBusy}
                onClick={() => onRespond(acceptFriendRequest)}
              >
                {popupBusy ? 'Saving…' : 'Accept'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <ConfirmDialog
        message={confirm?.message}
        onCancel={() => setConfirm(null)}
        onOk={() => {
          const action = confirm?.action;
          setConfirm(null);
          action?.();
        }}
      />
    </section>
  );
}

export default NotificationsBell;
