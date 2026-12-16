import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Heart,
  MessageCircle,
  Share2,
  ShoppingBag,
  ThumbsDown,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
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
import { reactionById } from '../../constants/reactions';
import ConfirmDialog from '../ConfirmDialog';
import ProfileImage from '../ProfileImage';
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

function notificationMark(type) {
  if (type === 'like') return { Icon: Heart, tone: 'var(--fb-error)' };
  if (type === 'dislike') return { Icon: ThumbsDown, tone: 'var(--fb-muted)' };
  if (type === 'comment' || type === 'message') return { Icon: MessageCircle, tone: 'var(--fb-accent-2)' };
  if (type === 'share') return { Icon: Share2, tone: 'var(--fb-accent)' };
  if (type === 'order') return { Icon: ShoppingBag, tone: 'var(--fb-accent)' };
  if (type === 'friend_accept') return { Icon: UserCheck, tone: 'var(--fb-success)' };
  if (type === 'friend_request' || type === 'follow') return { Icon: UserPlus, tone: 'var(--fb-accent)' };
  return { Icon: Bell, tone: 'var(--fb-accent)' };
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
      params.set(
        'focus',
        notification.type === 'share' ? 'shares' : notification.type === 'comment' ? 'comments' : 'likes',
      );
      if (notification.type === 'comment' && notification.contextId) {
        params.set('comment', notification.contextId);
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
    <section className="overflow-hidden rounded-2xl bg-white/90 ring-1 ring-slate-200">
      <div>
          <div className="border-b border-[color:var(--fb-border)] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--fb-accent)_18%,var(--fb-surface)),color-mix(in_srgb,var(--fb-glow)_12%,var(--fb-surface)))] px-4 py-4 sm:px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[color:var(--fb-accent)] text-[color:var(--fb-on-accent)] shadow-[0_10px_24px_color-mix(in_srgb,var(--fb-accent)_35%,transparent)]">
                  <Bell className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-tight text-slate-900">Notifications</h2>
                  {unreadCount > 0 ? (
                    <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[color:var(--fb-accent)] px-2.5 py-0.5 text-[11px] font-semibold text-[color:var(--fb-on-accent)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--fb-on-accent)]" aria-hidden="true" />
                      {unreadCount} unread
                    </p>
                  ) : status !== 'loading' && !error ? (
                    <p className="mt-0.5 text-xs text-slate-500">You’re all caught up</p>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--fb-border)] bg-[color:var(--fb-surface)] px-3 py-2 font-semibold text-[color:var(--fb-text)] shadow-sm hover:bg-[color:var(--fb-hover)]"
                  onClick={() => dispatch(markAllNotificationsRead())}
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark All Read
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--fb-error)_40%,var(--fb-border))] bg-[color:var(--fb-surface)] px-3 py-2 font-semibold text-rose-600 hover:bg-[color:var(--fb-error-bg)]"
                  onClick={onClearAll}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear All
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-3 p-3 sm:p-4">
          {error ? (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">{error}</p>
          ) : null}
          {info ? (
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">{info}</p>
          ) : null}

          {status === 'loading' ? (
            <div aria-busy="true" className="space-y-2.5">
              <p className="sr-only">Loading…</p>
              {[0, 1, 2].map((row) => (
                <div
                  key={row}
                  className="flex animate-pulse items-center gap-3 rounded-[1.15rem] border border-[color:var(--fb-border)] bg-[color:var(--fb-surface)] px-3 py-3"
                >
                  <span className="h-11 w-11 shrink-0 rounded-full bg-[color:var(--fb-elevated)]" />
                  <span className="min-w-0 flex-1 space-y-2">
                    <span className="block h-3 w-4/5 rounded-full bg-[color:var(--fb-elevated)]" />
                    <span className="block h-2.5 w-1/3 rounded-full bg-[color:var(--fb-elevated)]" />
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          {status !== 'loading' && items.length === 0 ? (
            <div className="rounded-[1.15rem] border border-dashed border-[color:var(--fb-border)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--fb-accent)_8%,var(--fb-surface)),var(--fb-surface))] px-4 py-12 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--fb-accent)_16%,var(--fb-surface))] text-[color:var(--fb-accent)]">
                <Bell className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-900">No notifications yet.</p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-slate-500">
                Likes, comments, shares, and requests will show up here.
              </p>
            </div>
          ) : null}

          <ul className="space-y-2.5">
            {items.map((notification) => {
              const actionable = isActionableFriendRequest(notification);
              const unread = !notification.isRead && notificationIsEmphasized(notification);
              const actorName = notification.actor?.fullName || '';
              const createdLabel = formatTimestamp(notification.createdAt);
              const mark = notificationMark(notification.type);
              const MarkIcon = mark.Icon;
              const reaction = reactionById(notification.reaction);
              return (
                <li
                  key={notification.id}
                  className={`rounded-[1.15rem] border px-3 py-3 transition duration-200 sm:px-4 ${
                    unread
                      ? 'border-[color-mix(in_srgb,var(--fb-accent)_42%,var(--fb-border))] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--fb-accent)_20%,var(--fb-surface)),color-mix(in_srgb,var(--fb-glow)_10%,var(--fb-surface)))] shadow-[0_10px_28px_color-mix(in_srgb,var(--fb-accent)_16%,transparent)] hover:shadow-[0_14px_32px_color-mix(in_srgb,var(--fb-accent)_24%,transparent)]'
                      : 'border-[color:var(--fb-border)] bg-[color:var(--fb-surface)] hover:bg-[color:var(--fb-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    className="flex w-full items-start gap-3 text-left"
                    onClick={() => onOpenItem(notification)}
                  >
                    <span className="relative mt-0.5 shrink-0">
                      <ProfileImage
                        src={notification.actor?.profilePicture}
                        className={`h-11 w-11 rounded-full object-cover ${
                          unread ? 'ring-2 ring-[color:var(--fb-accent)] ring-offset-2 ring-offset-[color:var(--fb-surface)]' : ''
                        }`}
                      >
                        <span
                          className={`flex h-11 w-11 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700 ${
                            unread ? 'ring-2 ring-[color:var(--fb-accent)] ring-offset-2 ring-offset-[color:var(--fb-surface)]' : ''
                          }`}
                        >
                          {nameInitials(actorName) || '?'}
                        </span>
                      </ProfileImage>
                      <span
                        className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[color:var(--fb-surface)] shadow-[0_0_0_1px_var(--fb-border)]"
                        style={{ color: mark.tone }}
                      >
                        {reaction ? (
                          <span className="text-[11px] leading-none" aria-hidden="true">
                            {reaction.emoji}
                          </span>
                        ) : (
                          <MarkIcon className="h-3 w-3" aria-hidden="true" />
                        )}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1 pt-0.5">
                      <span
                        className={`block text-sm leading-5 ${
                          unread
                            ? 'font-semibold text-[color:var(--fb-text)]'
                            : 'font-normal text-[color:var(--fb-muted)]'
                        }`}
                      >
                        {notification.message}
                      </span>
                      {actionable ? (
                        <span className="mt-1.5 inline-flex rounded-full bg-[color-mix(in_srgb,var(--fb-accent)_14%,var(--fb-surface))] px-2 py-0.5 text-[11px] font-semibold text-[color:var(--fb-accent)]">
                          Open to accept or decline
                        </span>
                      ) : null}
                      {unread ? <span className="sr-only">Unread</span> : null}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-2 pt-0.5">
                      {createdLabel ? (
                        <span className="text-[11px] font-medium text-slate-500">{createdLabel}</span>
                      ) : null}
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          unread
                            ? 'bg-[color:var(--fb-accent)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--fb-accent)_24%,transparent)]'
                            : 'bg-transparent'
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          </div>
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
