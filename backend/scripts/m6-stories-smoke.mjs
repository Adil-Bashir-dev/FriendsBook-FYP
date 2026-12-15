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
  const email = `m6_${label}_${stamp}@example.com`;
  await req('/auth/register', {
    method: 'POST',
    json: true,
    body: JSON.stringify({
      fullName: `M6 ${label}`,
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

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function formStory(buf, filename, type) {
  const f = new FormData();
  f.append('media', new Blob([buf], { type }), filename);
  return f;
}

const results = [];

const health = await req('/health');
results.push(['health', health.status === 200 ? 'ok' : 'fail', health.status]);

const userA = await registerAndLogin('a');
const userB = await registerAndLogin('b');
const userC = await registerAndLogin('c');
results.push(['auth', userA.token && userB.token ? 'ok' : 'fail', 'users']);

await req(`/users/${userA.id}/follow`, {
  method: 'POST',
  token: userB.token,
});

const unauth = await req('/stories');
results.push(['unauth_stories', unauth.status === 401 ? 'ok' : 'fail', unauth.status]);

const empty = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: new FormData(),
});
results.push(['empty_story', empty.status === 400 ? 'ok' : 'fail', empty.status]);

const gif = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: formStory(PNG_1X1, 'x.gif', 'image/gif'),
});
results.push(['reject_gif', gif.status === 400 ? 'ok' : 'fail', gif.status]);

const video = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: formStory(Buffer.from('fake'), 'x.mp4', 'video/mp4'),
});
results.push(['reject_video', video.status === 400 ? 'ok' : 'fail', video.status]);

const oversized = Buffer.alloc(5 * 1024 * 1024 + 10, 1);
const big = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: formStory(oversized, 'big.png', 'image/png'),
});
results.push([
  'reject_5mb',
  big.status === 400 || big.status === 413 ? 'ok' : 'fail',
  big.status,
]);

let socketGotStory = false;
const socketB = io(SOCKET_URL, {
  auth: { token: userB.token },
  transports: ['websocket'],
});
await new Promise((resolve) => {
  socketB.on('connect', resolve);
  setTimeout(resolve, 3000);
});
socketB.on('story:new', () => {
  socketGotStory = true;
});

const safe1 = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: formStory(PNG_1X1, 's1.png', 'image/png'),
});
results.push([
  'safe_story',
  safe1.status < 300 && safe1.data?.story?.status === 'PUBLISHED' ? 'ok' : 'fail',
  `${safe1.status} ${safe1.data?.moderation?.outcome || ''}`,
]);

const safe2 = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: formStory(PNG_1X1, 's2.png', 'image/png'),
});
results.push([
  'second_segment',
  safe2.status < 300 && safe2.data?.story?.id ? 'ok' : 'fail',
  safe2.status,
]);

await new Promise((r) => setTimeout(r, 800));
results.push(['socket_story_new', socketGotStory ? 'ok' : 'fail', String(socketGotStory)]);
socketB.disconnect();

const listB = await req('/stories', { token: userB.token });
const ringA = (listB.data?.rings || []).find((r) => r.authorId === userA.id);
results.push([
  'audience_follower_sees_ring',
  ringA && ringA.storyCount >= 2 ? 'ok' : 'fail',
  `count=${ringA?.storyCount}`,
]);

const listC = await req('/stories', { token: userC.token });
const ringForC = (listC.data?.rings || []).find((r) => r.authorId === userA.id);
results.push([
  'audience_outsider_hidden',
  !ringForC ? 'ok' : 'fail',
  `present=${!!ringForC}`,
]);

const storyId = safe1.data?.story?.id;
const view = storyId
  ? await req(`/stories/${storyId}`, { token: userB.token })
  : { status: 0, data: {} };
results.push(['view_story', view.status === 200 ? 'ok' : 'fail', view.status]);

const viewersOwner = storyId
  ? await req(`/stories/${storyId}/viewers`, { token: userA.token })
  : { status: 0, data: {} };
results.push([
  'viewers_owner',
  viewersOwner.status === 200 &&
  (viewersOwner.data?.viewers || []).some((v) => v.userId === userB.id)
    ? 'ok'
    : 'fail',
  viewersOwner.status,
]);

const viewersOther = storyId
  ? await req(`/stories/${storyId}/viewers`, { token: userB.token })
  : { status: 0, data: {} };
results.push([
  'viewers_forbidden',
  viewersOther.status === 403 ? 'ok' : 'fail',
  viewersOther.status,
]);

const unsafe = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: formStory(PNG_1X1, '__MOCK_UNSAFE__.png', 'image/png'),
});
results.push([
  'unsafe_story',
  unsafe.status === 400 ? 'ok' : 'fail',
  `${unsafe.status}`,
]);

const low = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: formStory(PNG_1X1, '__MOCK_LOW__.png', 'image/png'),
});
results.push(['low_story', low.status === 400 ? 'ok' : 'fail', low.status]);

const pending = await req('/stories', {
  method: 'POST',
  token: userA.token,
  body: formStory(PNG_1X1, '__MOCK_UNAVAILABLE__.png', 'image/png'),
});
results.push([
  'pending_story',
  pending.status < 300 &&
  pending.data?.story?.status === 'PENDING_MODERATION'
    ? 'ok'
    : 'fail',
  `${pending.status} ${pending.data?.story?.status || ''}`,
]);

const listAfterPending = await req('/stories', { token: userB.token });
const pendingId = pending.data?.story?.id;
const pendingVisible = (listAfterPending.data?.rings || []).some((r) =>
  (r.stories || []).some((s) => s.id === pendingId),
);
results.push([
  'pending_hidden_from_bar',
  !pendingVisible ? 'ok' : 'fail',
  `visible=${pendingVisible}`,
]);

const indexes = await mongoose.connection.collection('stories').indexes();
const ttl = indexes.find(
  (i) => i.key?.expiresAt === 1 && i.expireAfterSeconds === 0,
);
results.push(['ttl_index', ttl ? 'ok' : 'fail', ttl ? 'expiresAt' : 'missing']);

const feed = await req('/feed', { token: userB.token });
results.push(['m4_feed_regression', feed.status === 200 ? 'ok' : 'fail', feed.status]);

console.log('\nM6 stories smoke results:');
for (const [name, status, detail] of results) {
  console.log(`- ${name}: ${status} (${detail})`);
}

const failed = results.filter((r) => r[1] !== 'ok');
await mongoose.disconnect().catch(() => undefined);
process.exit(failed.length ? 1 : 0);
