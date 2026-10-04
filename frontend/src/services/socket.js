import { io } from 'socket.io-client';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') ||
  'http://localhost:3000';

let socket = null;

export function connectAppSocket(accessToken, handlers = {}) {
  if (!accessToken) {
    disconnectAppSocket();
    return null;
  }

  if (socket?.connected) {
    return socket;
  }

  if (socket) {
    socket.disconnect();
    socket = null;
  }

  socket = io(SOCKET_URL, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on('notification:new', (payload) => {
    handlers.onNotificationNew?.(payload);
  });
  socket.on('notification:handled', (payload) => {
    handlers.onNotificationHandled?.(payload);
  });
  socket.on('feed:new_post', (payload) => {
    handlers.onFeedNew?.(payload);
  });
  socket.on('reaction:update', (payload) => {
    handlers.onReactionUpdate?.(payload);
  });
  socket.on('story:new', (payload) => {
    handlers.onStoryNew?.(payload);
  });
  socket.on('story:view', (payload) => {
    handlers.onStoryView?.(payload);
  });
  socket.on('story:like', (payload) => {
    handlers.onStoryLike?.(payload);
  });
  socket.on('story:deleted', (payload) => {
    handlers.onStoryDeleted?.(payload);
  });
  socket.on('chat:message', (payload) => {
    handlers.onChatMessage?.(payload);
  });
  socket.on('chat:status', (payload) => {
    handlers.onChatStatus?.(payload);
  });
  socket.on('chat:typing', (payload) => {
    handlers.onChatTyping?.(payload);
  });
  socket.on('presence:update', (payload) => {
    handlers.onPresenceUpdate?.(payload);
  });
  socket.on('connect', () => {
    handlers.onSocketConnect?.(socket);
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
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export const disconnectNotificationsSocket = disconnectAppSocket;

export { SOCKET_URL };
