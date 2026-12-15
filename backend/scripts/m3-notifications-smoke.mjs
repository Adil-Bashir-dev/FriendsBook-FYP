import 'dotenv/config';
import mongoose from 'mongoose';
import { io } from 'socket.io-client';

const API = process.env.SMOKE_API_URL || 'http://127.0.0.1:3000/api';
const SOCKET_URL = process.env.SMOKE_SOCKET_URL || 'http://127.0.0.1:3000';
const password = 'Strong1!x';
const stamp = Date.now();

async function req(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function registerAndLogin(label) {
  const email = `m3_${label}_${stamp}@example.com`;
  await req('/auth/register', {
    method: 'POST',
    body: {
      fullName: `M3 ${label}`,
      email,
      password,
      confirmPassword: password,
    },
  });
  await mongoose.connect(process.env.MONGODB_URI);
  const otp = await mongoose.connection.collection('otps').findOne({ email });
  await req('/auth/verify-otp', {
    method: 'POST',
    body: { email, otp: otp.code },
  });
  const login = await req('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  await req('/users/me/interests', {
    method: 'PUT',
    token: login.data.accessToken,
    body: { interests: ['technology', 'education', 'travel', 'business'] },
  });
  const me = await req('/users/me', { token: login.data.accessToken });
  return {
    email,
    token: login.data.accessToken,
    id: me.data.id,
    fullName: me.data.fullName,
  };
}

function waitForSocketEvent(socket, event, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for ${event}`));
    }, timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

const results = [];

const health = await req('/health');
results.push(['health', health.status, health.data.database?.status]);

const userA = await registerAndLogin('a');
const userB = await registerAndLogin('b');
const userC = await registerAndLogin('c');
results.push(['auth_users', userA.token && userB.token ? 'ok' : 'fail', 'three users']);

const unauth = await req('/notifications');
results.push(['unauth_list', unauth.status, 'expected_401']);

const socketB = io(SOCKET_URL, {
  auth: { token: userB.token },
  transports: ['websocket'],
});
await new Promise((resolve, reject) => {
  socketB.on('connect', resolve);
  socketB.on('connect_error', reject);
  setTimeout(() => reject(new Error('socket connect timeout')), 8000);
});

const pendingSocket = waitForSocketEvent(socketB, 'notification:new');
const send = await req('/friends/requests', {
  method: 'POST',
  token: userA.token,
  body: { receiverId: userB.id },
});
results.push(['send_request', send.status, send.data.request?.id ? 'ok' : 'fail']);
const requestId = send.data.request?.id;

let socketPayload = null;
try {
  socketPayload = await pendingSocket;
  results.push([
    'socket_friend_request',
    socketPayload?.type === 'friend_request' ? 'ok' : 'fail',
    socketPayload?.message || '',
  ]);
} catch (error) {
  results.push(['socket_friend_request', 'fail', error.message]);
}
socketB.disconnect();

const listB = await req('/notifications', { token: userB.token });
const hasFriendRequest = (listB.data.notifications || []).some(
  (n) => n.type === 'friend_request' && n.actorId === userA.id,
);
results.push([
  'list_friend_request',
  listB.status === 200 && hasFriendRequest ? 'ok' : 'fail',
  `unread=${listB.data.unreadCount}`,
]);

const foreignId = listB.data.notifications?.[0]?.id;
const otherMark = await req(`/notifications/${foreignId}/read`, {
  method: 'PATCH',
  token: userA.token,
});
results.push(['foreign_mark_read', otherMark.status, 'expected_403']);

const accept = await req(`/friends/requests/${requestId}/accept`, {
  method: 'POST',
  token: userB.token,
});
results.push(['accept_request', accept.status, 'ok']);

const listAAfterAccept = await req('/notifications', { token: userA.token });
const hasAccept = (listAAfterAccept.data.notifications || []).some(
  (n) => n.type === 'friend_accept' && n.actorId === userB.id,
);
results.push(['accept_notification', hasAccept ? 'ok' : 'fail', 'ok']);

const follow = await req(`/users/${userB.id}/follow`, {
  method: 'POST',
  token: userC.token,
});
results.push(['follow', follow.status, 'ok']);
const listBFollow = await req('/notifications', { token: userB.token });
const hasFollow = (listBFollow.data.notifications || []).some(
  (n) => n.type === 'follow' && n.actorId === userC.id,
);
results.push(['follow_notification', hasFollow ? 'ok' : 'fail', 'ok']);

const beforeUnfollowCount = listBFollow.data.notifications?.length || 0;
await req(`/users/${userB.id}/follow`, {
  method: 'DELETE',
  token: userC.token,
});
const afterUnfollow = await req('/notifications', { token: userB.token });
results.push([
  'unfollow_no_notification',
  (afterUnfollow.data.notifications || []).length === beforeUnfollowCount
    ? 'ok'
    : 'fail',
  'ok',
]);

// Decline flow A -> C
const send2 = await req('/friends/requests', {
  method: 'POST',
  token: userA.token,
  body: { receiverId: userC.id },
});
const decline = await req(`/friends/requests/${send2.data.request.id}/reject`, {
  method: 'POST',
  token: userC.token,
});
results.push(['decline_request', decline.status, 'ok']);
const listADecline = await req('/notifications', { token: userA.token });
const hasDecline = (listADecline.data.notifications || []).some(
  (n) =>
    n.type === 'friend_request' &&
    n.actorId === userC.id &&
    String(n.message).toLowerCase().includes('declined'),
);
results.push(['decline_notification', hasDecline ? 'ok' : 'fail', 'ok']);

const remaining = await mongoose.connection
  .collection('friendrequests')
  .findOne({ _id: new mongoose.Types.ObjectId(send2.data.request.id) });
results.push(['decline_deletes_request', remaining ? 'fail' : 'ok', 'deleted']);

const oneId = (listBFollow.data.notifications || []).find((n) => !n.isRead)?.id;
const markOne = await req(`/notifications/${oneId}/read`, {
  method: 'PATCH',
  token: userB.token,
});
results.push([
  'mark_one_read',
  markOne.status === 200 && markOne.data.notification?.isRead ? 'ok' : 'fail',
  `unread=${markOne.data.unreadCount}`,
]);

const markAll = await req('/notifications/read-all', {
  method: 'PATCH',
  token: userB.token,
});
const listBRead = await req('/notifications', { token: userB.token });
results.push([
  'mark_all_read',
  markAll.status === 200 && listBRead.data.unreadCount === 0 ? 'ok' : 'fail',
  `unread=${listBRead.data.unreadCount}`,
]);

const clearB = await req('/notifications', {
  method: 'DELETE',
  token: userB.token,
});
const listBCleared = await req('/notifications', { token: userB.token });
const listAStill = await req('/notifications', { token: userA.token });
results.push([
  'clear_all_own_only',
  clearB.status === 200 &&
  (listBCleared.data.notifications || []).length === 0 &&
  (listAStill.data.notifications || []).length > 0
    ? 'ok'
    : 'fail',
  `a_count=${listAStill.data.notifications?.length}`,
]);

// Offline persistence: C -> A (no socket for A); remains available via REST
const send3 = await req('/friends/requests', {
  method: 'POST',
  token: userC.token,
  body: { receiverId: userA.id },
});
results.push([
  'offline_send',
  send3.status === 201 && send3.data.request?.id ? 'ok' : 'fail',
  String(send3.status),
]);
const offlineList = await req('/notifications', { token: userA.token });
const offlineHas = (offlineList.data.notifications || []).some(
  (n) => n.type === 'friend_request' && n.actorId === userC.id,
);
results.push(['offline_persist_rest', offlineHas ? 'ok' : 'fail', 'ok']);

await mongoose.disconnect();
for (const row of results) console.log(row.join(' | '));

const failed = results.filter((r) => String(r[1]).includes('fail') || r[1] === 'fail');
if (failed.length) {
  process.exitCode = 1;
}
