import { io } from 'socket.io-client';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') ||
  'http://localhost:3000';

let socket = null;

export function connectNotificationsSocket(accessToken, onNotificationNew) {
  if (!accessToken) {
    disconnectNotificationsSocket();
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
    if (typeof onNotificationNew === 'function') {
      onNotificationNew(payload);
    }
  });

  return socket;
}

export function disconnectNotificationsSocket() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export { SOCKET_URL };
