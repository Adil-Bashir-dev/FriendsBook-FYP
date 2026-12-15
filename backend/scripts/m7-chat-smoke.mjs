import 'dotenv/config';
import mongoose from 'mongoose';
import { io } from 'socket.io-client';

const API = process.env.SMOKE_API_URL || 'http://127.0.0.1:3000/api';
const SOCKET_URL = process.env.SMOKE_SOCKET_URL || 'http://127.0.0.1:3000';
const password = 'Strong1!x';
const stamp = Date.now();

async function req(path, opts = {}) {
  const headers = {
    ...(opts.json ? { 'Content-Type': 'application/json' } : {}),
    ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
  };
  const res = await fetch(`${API}${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function registerAndLogin(label) {
  const email = `m7_${label}_${stamp}@example.com`;
  await req('/auth/register', {
    method: 'POST',
    json: true,
    body: JSON.stringify({
      fullName: `M7 ${label}`,
      email,
      password,
      confirmPassword: password,
    }),
  });
  await mongoose.connect(process.env.MONGODB_URI);
  const otp = await mongoose.connection.collection('otps').findOne({ email });
  await req('/auth/verify-otp', {
    method: 'POST',
    json: true,
    body: JSON.stringify({ email, otp: otp.code }),
  });
  const login = await req('/auth/login', {
    method: 'POST',
    json: true,
    body: JSON.stringify({ email, password }),
  });
  await req('/users/me/interests', {
    method: 'PUT',
    json: true,
    token: login.data.accessToken,
    body: JSON.stringify({
      interests: ['technology', 'education', 'travel', 'business'],
    }),
  });
  const me = await req('/users/me', { token: login.data.accessToken });
  return { token: login.data.accessToken, id: me.data.id };
}

function connectSocket(token) {
  return io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket'],
  });
}

function waitEvent(socket, event, ms = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${event}`)), ms);
    socket.once(event, (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

const results = [];

const health = await req('/health');
results.push(['health', health.status === 200 ? 'ok' : 'fail', health.status]);

const userA = await registerAndLogin('a');
const userB = await registerAndLogin('b');
const userC = await registerAndLogin('c');
results.push(['auth', userA.token && userB.token ? 'ok' : 'fail', 'users']);

// Make A and B friends
const reqAb = await req('/friends/requests', {
  method: 'POST',
  token: userA.token,
  json: true,
  body: JSON.stringify({ receiverId: userB.id }),
});
const requests = await req('/friends/requests?direction=incoming', {
  token: userB.token,
});
const pending = (requests.data?.requests || []).find(
  (r) => r.senderId === userA.id || r.sender?.id === userA.id,
);
const accept = pending
  ? await req(`/friends/requests/${pending.id}/accept`, {
      method: 'POST',
      token: userB.token,
    })
  : { status: 0 };
results.push([
  'friends',
  accept.status < 300 ? 'ok' : 'fail',
  `${reqAb.status}/${accept.status}`,
]);

const unauth = await req('/conversations');
results.push(['unauth', unauth.status === 401 ? 'ok' : 'fail', unauth.status]);

const nonFriend = await req('/conversations', {
  method: 'POST',
  token: userA.token,
  json: true,
  body: JSON.stringify({ friendId: userC.id }),
});
results.push([
  'non_friend_blocked',
  nonFriend.status === 403 ? 'ok' : 'fail',
  nonFriend.status,
]);

const create = await req('/conversations', {
  method: 'POST',
  token: userA.token,
  json: true,
  body: JSON.stringify({ friendId: userB.id }),
});
const conversationId = create.data?.conversation?.id;
results.push([
  'create_conversation',
  create.status < 300 && conversationId ? 'ok' : 'fail',
  create.status,
]);

const socketA = connectSocket(userA.token);
const socketB = connectSocket(userB.token);
await Promise.all([
  new Promise((r) => socketA.on('connect', r)),
  new Promise((r) => socketB.on('connect', r)),
]);

socketB.emit('chat:active', { conversationId: null });

const receivedPromise = waitEvent(socketB, 'chat:message');
const sendAck = await new Promise((resolve) => {
  socketA.timeout(5000).emit(
    'chat:send',
    {
      conversationId,
      content: 'Hello from M7 smoke',
      clientMessageId: `smoke-${stamp}`,
    },
    (err, res) => resolve(err ? { ok: false, error: String(err) } : res),
  );
});
results.push([
  'socket_send',
  sendAck?.ok && sendAck?.message?.content ? 'ok' : 'fail',
  sendAck?.ok ? sendAck.message.status : sendAck?.error,
]);

let delivered = false;
try {
  const payload = await receivedPromise;
  delivered = payload?.message?.content === 'Hello from M7 smoke';
} catch {
  delivered = false;
}
results.push(['socket_receive', delivered ? 'ok' : 'fail', String(delivered)]);

const history = await req(`/conversations/${conversationId}/messages`, {
  token: userB.token,
});
results.push([
  'history',
  history.status === 200 && (history.data?.messages || []).length >= 1
    ? 'ok'
    : 'fail',
  history.status,
]);

const emptySend = await new Promise((resolve) => {
  socketA.timeout(5000).emit(
    'chat:send',
    { conversationId, content: '   ' },
    (err, res) => resolve(err ? { ok: false, error: String(err) } : res),
  );
});
results.push(['empty_rejected', emptySend?.ok === false ? 'ok' : 'fail', '']);

socketB.emit('chat:active', { conversationId });
const seenAck = await new Promise((resolve) => {
  socketB.timeout(5000).emit(
    'chat:ack-seen',
    {
      conversationId,
      upToMessageId: sendAck?.message?.id,
    },
    (err, res) => resolve(err ? { ok: false, error: String(err) } : res),
  );
});
results.push([
  'ack_seen',
  seenAck?.ok && seenAck?.updated >= 1 ? 'ok' : 'fail',
  seenAck?.updated,
]);

const list = await req('/conversations', { token: userB.token });
const convo = (list.data?.conversations || []).find(
  (c) => c.id === conversationId,
);
results.push([
  'unread_cleared',
  convo && convo.unreadCount === 0 ? 'ok' : 'fail',
  `unread=${convo?.unreadCount}`,
]);

// Presence: C is not friend — A should get presence from B if friends
let presenceOk = false;
const presencePromise = waitEvent(socketA, 'presence:update', 8000).then(
  (p) => {
    presenceOk = p?.userId === userB.id;
  },
);
socketB.disconnect();
try {
  await presencePromise;
} catch {
  presenceOk = false;
}
results.push(['presence_offline', presenceOk ? 'ok' : 'fail', String(presenceOk)]);

const feed = await req('/feed', { token: userA.token });
results.push(['m4_regression_feed', feed.status === 200 ? 'ok' : 'fail', feed.status]);

const stories = await req('/stories', { token: userA.token });
results.push([
  'm6_regression_stories',
  stories.status === 200 ? 'ok' : 'fail',
  stories.status,
]);

socketA.disconnect();

console.log('\nM7 chat smoke results:');
for (const [name, status, detail] of results) {
  console.log(`- ${name}: ${status} (${detail})`);
}

const failed = results.filter((r) => r[1] !== 'ok');
await mongoose.disconnect().catch(() => undefined);
process.exit(failed.length ? 1 : 0);
