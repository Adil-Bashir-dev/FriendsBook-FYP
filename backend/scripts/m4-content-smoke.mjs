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
  const email = `m4_${label}_${stamp}@example.com`;
  await req('/auth/register', {
    method: 'POST',
    json: true,
    body: JSON.stringify({
      fullName: `M4 ${label}`,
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

const results = [];
const health = await req('/health');
results.push(['health', health.status, health.data.database?.status]);

const userA = await registerAndLogin('a');
const userB = await registerAndLogin('b');
results.push(['auth', userA.token && userB.token ? 'ok' : 'fail', 'users']);

await req(`/users/${userA.id}/follow`, {
  method: 'POST',
  token: userB.token,
});

const unauth = await req('/feed');
results.push(['unauth_feed', unauth.status, 'expected_401']);

const empty = await req('/posts', {
  method: 'POST',
  token: userA.token,
  body: (() => {
    const f = new FormData();
    f.append('content', '   ');
    return f;
  })(),
});
results.push(['empty_post', empty.status, 'expected_400']);

const socketB = io(SOCKET_URL, {
  auth: { token: userB.token },
  transports: ['websocket'],
});
await new Promise((resolve, reject) => {
  socketB.on('connect', resolve);
  socketB.on('connect_error', reject);
  setTimeout(() => reject(new Error('socket timeout')), 8000);
});
const pendingFeed = new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('feed event timeout')), 8000);
  socketB.once('feed:new_post', (payload) => {
    clearTimeout(t);
    resolve(payload);
  });
});

const created = await req('/posts', {
  method: 'POST',
  token: userA.token,
  body: (() => {
    const f = new FormData();
    f.append('content', `Hello feed ${stamp}`);
    return f;
  })(),
});
results.push(['create_post', created.status, created.data.post?.id ? 'ok' : 'fail']);
const postId = created.data.post?.id;

try {
  const payload = await pendingFeed;
  results.push([
    'socket_feed_new_post',
    payload?.itemType === 'post' ? 'ok' : 'fail',
    'ok',
  ]);
} catch (e) {
  results.push(['socket_feed_new_post', 'fail', e.message]);
}
socketB.disconnect();

const feedB = await req('/feed', { token: userB.token });
const seesPost = (feedB.data.items || []).some(
  (i) => i.itemType === 'post' && i.post?.id === postId,
);
results.push(['feed_follower_sees_post', seesPost ? 'ok' : 'fail', 'ok']);

const like = await req(`/posts/${postId}/like`, {
  method: 'POST',
  token: userB.token,
});
results.push([
  'like',
  like.status === 201 || like.status === 200 ? 'ok' : 'fail',
  String(like.status),
]);
const dislike = await req(`/posts/${postId}/dislike`, {
  method: 'POST',
  token: userB.token,
});
const exclusive =
  dislike.data.post?.dislikeCount === 1 && dislike.data.post?.likeCount === 0;
results.push(['like_dislike_exclusive', exclusive ? 'ok' : 'fail', 'ok']);

const comment = await req(`/posts/${postId}/comments`, {
  method: 'POST',
  token: userB.token,
  json: true,
  body: JSON.stringify({ content: 'Nice post' }),
});
results.push(['comment', comment.status === 201 || comment.status === 200 ? 'ok' : 'fail', 'ok']);

const notifA = await req('/notifications', { token: userA.token });
const hasLikeOrComment = (notifA.data.notifications || []).some((n) =>
  ['like', 'dislike', 'comment'].includes(n.type),
);
results.push(['content_notifications', hasLikeOrComment ? 'ok' : 'fail', 'ok']);

const selfLike = await req(`/posts/${postId}/like`, {
  method: 'POST',
  token: userA.token,
});
const notifAfterSelf = await req('/notifications', { token: userA.token });
const selfNotified = (notifAfterSelf.data.notifications || []).some(
  (n) => n.actorId === userA.id && n.referenceId === postId,
);
results.push([
  'no_self_notification',
  selfLike.status < 400 && !selfNotified ? 'ok' : 'fail',
  'ok',
]);

const report = await req(`/posts/${postId}/report`, {
  method: 'POST',
  token: userB.token,
  json: true,
  body: JSON.stringify({ reason: 'Spam or misleading' }),
});
results.push(['report', report.status < 400 ? 'ok' : 'fail', report.data.message || '']);

const delOther = await req(`/posts/${postId}`, {
  method: 'DELETE',
  token: userB.token,
});
results.push(['delete_other_forbidden', delOther.status, 'expected_403']);

const delOwn = await req(`/posts/${postId}`, {
  method: 'DELETE',
  token: userA.token,
});
results.push(['soft_delete', delOwn.status < 400 ? 'ok' : 'fail', 'ok']);

const feedAfterDelete = await req('/feed', { token: userB.token });
const stillVisible = (feedAfterDelete.data.items || []).some(
  (i) => i.itemType === 'post' && i.post?.id === postId,
);
results.push(['deleted_hidden_from_feed', stillVisible ? 'fail' : 'ok', 'ok']);

await mongoose.disconnect();
for (const row of results) console.log(row.join(' | '));
if (results.some((r) => String(r[1]).includes('fail'))) process.exitCode = 1;
