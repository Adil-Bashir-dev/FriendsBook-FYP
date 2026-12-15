import { io } from 'socket.io-client';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') ||
  'http://localhost:3000';

let socket = null;
let activeToken = null;
const handlersRef = {};

function useHandlers(handlers = {}) {
  Object.keys(handlersRef).forEach((key) => {
    delete handlersRef[key];
  });
  Object.assign(handlersRef, handlers);
}

export function connectAppSocket(accessToken, handlers = {}) {
  useHandlers(handlers);
  if (!accessToken) {
    disconnectAppSocket();
    return null;
  }

  if (socket && activeToken === accessToken) {
    return socket;
  }

  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  activeToken = accessToken;

  socket = io(SOCKET_URL, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on('notification:new', (payload) => {
    handlersRef.onNotificationNew?.(payload);
  });
  socket.on('notification:handled', (payload) => {
    handlersRef.onNotificationHandled?.(payload);
  });
  socket.on('feed:new_post', (payload) => {
    handlersRef.onFeedNew?.(payload);
  });
  socket.on('reaction:update', (payload) => {
    handlersRef.onReactionUpdate?.(payload);
  });
  socket.on('feed:post_deleted', (payload) => {
    handlersRef.onFeedPostDeleted?.(payload);
  });
  socket.on('feed:comment', (payload) => {
    handlersRef.onFeedComment?.(payload);
  });
  socket.on('reel:engagement', (payload) => {
    handlersRef.onReelEngagement?.(payload);
  });
  socket.on('reel:comment', (payload) => {
    handlersRef.onReelComment?.(payload);
  });
  socket.on('reel:deleted', (payload) => {
    handlersRef.onReelDeleted?.(payload);
  });
  socket.on('story:new', (payload) => {
    handlersRef.onStoryNew?.(payload);
  });
  socket.on('story:view', (payload) => {
    handlersRef.onStoryView?.(payload);
  });
  socket.on('story:like', (payload) => {
    handlersRef.onStoryLike?.(payload);
  });
  socket.on('story:deleted', (payload) => {
    handlersRef.onStoryDeleted?.(payload);
  });
  socket.on('moderation:update', (payload) => {
    handlersRef.onModerationUpdate?.(payload);
  });
  socket.on('account:suspended', (payload) => {
    handlersRef.onAccountSuspended?.(payload);
  });
  socket.on('friend:removed', (payload) => {
    handlersRef.onFriendRemoved?.(payload);
  });
  socket.on('user:updated', (payload) => {
    handlersRef.onUserUpdated?.(payload);
  });
  socket.on('profile:visibility', (payload) => {
    handlersRef.onProfileVisibility?.(payload);
  });
  socket.on('social:updated', (payload) => {
    handlersRef.onSocialUpdated?.(payload);
  });
  socket.on('chat:message', (payload) => {
    handlersRef.onChatMessage?.(payload);
  });
  socket.on('chat:message-updated', (payload) => {
    handlersRef.onChatMessageUpdated?.(payload);
  });
  socket.on('chat:message-deleted', (payload) => {
    handlersRef.onChatMessageDeleted?.(payload);
  });
  socket.on('chat:status', (payload) => {
    handlersRef.onChatStatus?.(payload);
  });
  socket.on('chat:typing', (payload) => {
    handlersRef.onChatTyping?.(payload);
  });
  socket.on('presence:update', (payload) => {
    handlersRef.onPresenceUpdate?.(payload);
  });
  socket.on('presence:snapshot', (payload) => {
    handlersRef.onPresenceSnapshot?.(payload);
  });
  socket.on('marketplace:update', (payload) => {
    handlersRef.onMarketplaceUpdate?.(payload);
  });
  socket.on('call:incoming', (payload) => {
    handlersRef.onCallIncoming?.(payload);
  });
  socket.on('call:accepted', (payload) => {
    handlersRef.onCallAccepted?.(payload);
  });
  socket.on('call:ended', (payload) => {
    handlersRef.onCallEnded?.(payload);
  });
  socket.on('call:signal', (payload) => {
    handlersRef.onCallSignal?.(payload);
  });
  socket.on('call:mute', (payload) => {
    handlersRef.onCallMute?.(payload);
  });
  socket.on('connect', () => {
    handlersRef.onSocketConnect?.(socket);
  });

  return socket;
}

export function getAppSocket() {
  return socket;
}

/** @deprecated use connectAppSocket */
export function connectNotificationsSocket(accessToken, onNotificationNew) {
  return connectAppSocket(accessToken, { onNotificationNew });
}

export function disconnectAppSocket() {
  activeToken = null;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export const disconnectNotificationsSocket = disconnectAppSocket;

export { SOCKET_URL };
