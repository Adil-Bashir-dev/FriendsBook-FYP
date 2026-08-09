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
  });

  socket.on('notification:new', (payload) => {
    handlers.onNotificationNew?.(payload);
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
