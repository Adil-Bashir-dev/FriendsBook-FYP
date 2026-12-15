import 'dotenv/config';
import mongoose from 'mongoose';

const API = process.env.SMOKE_API_URL || 'http://127.0.0.1:3000/api';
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
  const email = `m5_${label}_${stamp}@example.com`;
  await req('/auth/register', {
    method: 'POST',
    json: true,
    body: JSON.stringify({
      fullName: `M5 ${label}`,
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

function formPost(content) {
  const f = new FormData();
  f.append('content', content);
  return f;
}

const results = [];

const health = await req('/health');
results.push(['health', health.status === 200 ? 'ok' : 'fail', health.status]);

const userA = await registerAndLogin('a');
const userB = await registerAndLogin('b');
results.push(['auth', userA.token && userB.token ? 'ok' : 'fail', 'users']);

await req(`/users/${userA.id}/follow`, {
  method: 'POST',
  token: userB.token,
});

const safe = await req('/posts', {
  method: 'POST',
  token: userA.token,
  body: formPost('Hello friends from M5 SAFE post'),
});
results.push([
  'safe_post',
  safe.status === 201 || safe.status === 200 ? 'ok' : 'fail',
  `${safe.status} ${safe.data?.moderation?.outcome || ''}`,
]);
const safePostId = safe.data?.post?.id;

const unsafe = await req('/posts', {
  method: 'POST',
  token: userA.token,
  body: formPost('This contains __MOCK_UNSAFE__ material'),
});
results.push([
  'unsafe_reject',
  unsafe.status === 400 && !unsafe.data?.post ? 'ok' : 'fail',
  `${unsafe.status}`,
]);

const low = await req('/posts', {
  method: 'POST',
  token: userA.token,
  body: formPost('Borderline __MOCK_LOW__ content'),
});
results.push([
  'low_confidence_reject',
  low.status === 400 ? 'ok' : 'fail',
  `${low.status}`,
]);

const pending = await req('/posts', {
  method: 'POST',
  token: userA.token,
  body: formPost('Please hold __MOCK_UNAVAILABLE__'),
});
results.push([
  'unavailable_pending',
  pending.status < 300 &&
  pending.data?.post?.status === 'PENDING_MODERATION' &&
  pending.data?.moderation?.outcome === 'HOLD_PENDING'
    ? 'ok'
    : 'fail',
  `${pending.status} ${pending.data?.post?.status || ''}`,
]);
const pendingId = pending.data?.post?.id;

const statusOwner = pendingId
  ? await req(`/moderation/status/${pendingId}`, { token: userA.token })
  : { status: 0, data: {} };
results.push([
  'status_owner',
  statusOwner.status === 200 &&
  statusOwner.data?.moderation?.status === 'PENDING'
    ? 'ok'
    : 'fail',
  `${statusOwner.status}`,
]);

const statusOther = pendingId
  ? await req(`/moderation/status/${pendingId}`, { token: userB.token })
  : { status: 0, data: {} };
results.push([
  'status_forbidden',
  statusOther.status === 403 ? 'ok' : 'fail',
  `${statusOther.status}`,
]);

const feedB = await req('/feed', { token: userB.token });
const feedHasPending = (feedB.data?.items || []).some(
  (i) => i.post?.id === pendingId,
);
const feedHasSafe = (feedB.data?.items || []).some(
  (i) => i.post?.id === safePostId,
);
results.push([
  'feed_excludes_pending',
  !feedHasPending && feedHasSafe ? 'ok' : 'fail',
  `pending=${feedHasPending} safe=${feedHasSafe}`,
]);

const unsafeComment = safePostId
  ? await req(`/posts/${safePostId}/comments`, {
      method: 'POST',
      token: userB.token,
      json: true,
      body: JSON.stringify({ content: '__MOCK_UNSAFE__ comment' }),
    })
  : { status: 0, data: {} };
results.push([
  'unsafe_comment_reject',
  unsafeComment.status === 400 ? 'ok' : 'fail',
  `${unsafeComment.status}`,
]);

const reel = await req('/reels', {
  method: 'POST',
  token: userA.token,
  body: (() => {
    const f = new FormData();
    f.append('caption', 'blocked reel');
    f.append(
      'video',
      new Blob([Buffer.from('fake')], { type: 'video/mp4' }),
      'r.mp4',
    );
    return f;
  })(),
});
results.push([
  'reel_blocked',
  reel.status === 400 ? 'ok' : 'fail',
  `${reel.status}`,
]);

const report = safePostId
  ? await req(`/posts/${safePostId}/report`, {
      method: 'POST',
      token: userB.token,
      json: true,
      body: JSON.stringify({ reason: 'Looks like __MOCK_UNSAFE__ after publish' }),
    })
  : { status: 0, data: {} };
// Report re-scans post content (not report reason text) — post body is SAFE,
// so hidden should be false. Separate check: force hide via DB update of content then re-report.
results.push([
  'report_rescan_safe_post',
  report.status === 201 || report.status === 200 ? 'ok' : 'fail',
  `hidden=${report.data?.moderation?.hidden}`,
]);

if (safePostId) {
  await mongoose.connection.collection('posts').updateOne(
    { _id: new mongoose.Types.ObjectId(safePostId) },
    { $set: { content: 'Now unsafe __MOCK_UNSAFE__' } },
  );
  const report2 = await req(`/posts/${safePostId}/report`, {
    method: 'POST',
    token: userB.token,
    json: true,
    body: JSON.stringify({ reason: 'Re-check after edit' }),
  });
  results.push([
    'report_rescan_hides_unsafe',
    report2.data?.moderation?.hidden === true ? 'ok' : 'fail',
    `hidden=${report2.data?.moderation?.hidden}`,
  ]);

  const feedAfter = await req('/feed', { token: userB.token });
  const stillVisible = (feedAfter.data?.items || []).some(
    (i) => i.post?.id === safePostId,
  );
  results.push([
    'hidden_post_left_feed',
    !stillVisible ? 'ok' : 'fail',
    `visible=${stillVisible}`,
  ]);
}

console.log('\nM5 moderation smoke results:');
for (const [name, status, detail] of results) {
  console.log(`- ${name}: ${status} (${detail})`);
}

const failed = results.filter((r) => r[1] !== 'ok');
await mongoose.disconnect().catch(() => undefined);
process.exit(failed.length ? 1 : 0);
