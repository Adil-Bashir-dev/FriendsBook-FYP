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
  setPanelOpen,
} from '../../features/notifications/notificationsSlice';
import { openLikedStory } from '../../features/stories/storiesSlice';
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
  const { items, unreadCount, panelOpen, status, error, info } = useSelector(
    (state) => state.notifications,
  );
  const [requestPopup, setRequestPopup] = useState(null);
  const [popupBusy, setPopupBusy] = useState(false);
  const [popupError, setPopupError] = useState('');
  const rootRef = useRef(null);

  useEffect(() => {
    if (!accessToken) return;
    dispatch(loadNotifications());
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

  useEffect(() => {
    if (!panelOpen) return undefined;
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        dispatch(setPanelOpen(false));
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [panelOpen, dispatch]);

  const openPanel = () => {
    if (panelOpen) {
      dispatch(setPanelOpen(false));
      return;
    }
    dispatch(setPanelOpen(true));
    dispatch(clearNotificationsMessages());
    const refresh = async () => {
      if (unreadCount > 0) {
        const marked = await dispatch(markAllNotificationsRead({ silent: true }));
        if (markAllNotificationsRead.rejected.match(marked)) {
          dispatch(loadNotifications());
          return;
        }
      }
      dispatch(loadNotifications());
    };
    refresh();
  };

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
      dispatch(setPanelOpen(false));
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
    if (notification.actorId && notification.actorId !== user?.id) {
      dispatch(setPanelOpen(false));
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
    if (window.confirm('Delete all notifications?')) {
      dispatch(clearAllNotifications());
    }
  };

  return (
    <div className="relative" ref={rootRef}>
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
              const storyLike = isStoryLike(notification);
              const emphasized = notificationIsEmphasized(notification);
              const actorName = notification.actor?.fullName || '';
              const createdLabel = formatTimestamp(notification.createdAt);
              return (
                <li
                  key={notification.id}
                  className={`rounded-lg border px-3 py-2 ${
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
                    {storyLike ? (
                      notification.actor?.profilePicture ? (
                        <img
                          src={notification.actor.profilePicture}
                          alt=""
                          className="mt-0.5 h-8 w-8 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
                          {nameInitials(actorName) || '?'}
                        </span>
                      )
                    ) : null}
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
      ) : null}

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
    </div>
  );
}

export default NotificationsBell;
