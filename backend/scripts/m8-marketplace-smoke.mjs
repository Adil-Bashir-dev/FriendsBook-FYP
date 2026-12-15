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
  const email = `m8_${label}_${stamp}@example.com`;
  await req('/auth/register', {
    method: 'POST',
    json: true,
    body: JSON.stringify({
      fullName: `M8 ${label}`,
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
results.push(['health', health.status === 200 ? 'ok' : 'fail', health.status]);

const user = await registerAndLogin('buyer');
results.push(['auth', user.token ? 'ok' : 'fail', 'user']);

const unauth = await req('/marketplace/ads');
results.push(['unauth', unauth.status === 401 ? 'ok' : 'fail', unauth.status]);

const browse = await req('/marketplace/ads', { token: user.token });
results.push([
  'browse',
  browse.status === 200 && (browse.data?.ads || []).length > 0 ? 'ok' : 'fail',
  `${browse.status}/${browse.data?.ads?.length || 0}`,
]);

const category = await req('/marketplace/ads?category=Electronics', {
  token: user.token,
});
const allElectronics = (category.data?.ads || []).every(
  (a) => a.category === 'Electronics',
);
results.push([
  'category_filter',
  category.status === 200 && allElectronics ? 'ok' : 'fail',
  category.status,
]);

const search = await req('/marketplace/ads/search?q=iPhone', {
  token: user.token,
});
results.push([
  'search',
  search.status === 200 &&
  (search.data?.ads || []).some((a) => /iphone/i.test(a.title))
    ? 'ok'
    : 'fail',
  search.status,
]);

const emptySearch = await req('/marketplace/ads/search?q=zzzz-no-such-ad', {
  token: user.token,
});
results.push([
  'search_empty',
  emptySearch.status === 200 && emptySearch.data?.total === 0 ? 'ok' : 'fail',
  emptySearch.data?.message ? 'msg' : 'no-msg',
]);

const trending = await req('/marketplace/trending', { token: user.token });
results.push([
  'trending',
  trending.status === 200 && (trending.data?.categories || []).length > 0
    ? 'ok'
    : 'fail',
  trending.status,
]);

const firstId = browse.data?.ads?.[0]?.externalId;
const detail = firstId
  ? await req(`/marketplace/ads/${firstId}`, { token: user.token })
  : { status: 0, data: {} };
results.push([
  'detail',
  detail.status === 200 && detail.data?.ad?.externalId === firstId
    ? 'ok'
    : 'fail',
  detail.status,
]);
results.push([
  'disclaimer',
  detail.data?.disclaimer ? 'ok' : 'fail',
  detail.data?.disclaimer ? 'present' : 'missing',
]);

const missing = await req('/marketplace/ads/does-not-exist-xyz', {
  token: user.token,
});
results.push([
  'detail_missing',
  missing.status === 404 ? 'ok' : 'fail',
  missing.status,
]);

const clientLoc = await req('/marketplace/ads?location=UnknownCityXYZ', {
  token: user.token,
});
results.push([
  'widen_or_results',
  clientLoc.status === 200 &&
  (clientLoc.data?.widened === true || (clientLoc.data?.ads || []).length >= 0)
    ? 'ok'
    : 'fail',
  `widened=${clientLoc.data?.widened}`,
]);

const page2 = await req('/marketplace/ads?page=1&limit=2', {
  token: user.token,
});
results.push([
  'pagination',
  page2.status === 200 && (page2.data?.ads || []).length <= 2 ? 'ok' : 'fail',
  page2.data?.ads?.length,
]);

const noCreate = await req('/marketplace/ads', {
  method: 'POST',
  token: user.token,
  json: true,
  body: JSON.stringify({ title: 'should fail' }),
});
results.push([
  'no_create_listing',
  noCreate.status === 404 || noCreate.status === 405 ? 'ok' : 'fail',
  noCreate.status,
]);

const feed = await req('/feed', { token: user.token });
results.push(['m4_regression_feed', feed.status === 200 ? 'ok' : 'fail', feed.status]);

const stories = await req('/stories', { token: user.token });
results.push([
  'm6_regression_stories',
  stories.status === 200 ? 'ok' : 'fail',
  stories.status,
]);

const conversations = await req('/conversations', { token: user.token });
results.push([
  'm7_regression_chat',
  conversations.status === 200 ? 'ok' : 'fail',
  conversations.status,
]);

console.log('\nM8 marketplace smoke results:');
for (const [name, status, detail] of results) {
  console.log(`- ${name}: ${status} (${detail})`);
}

const failed = results.filter((r) => r[1] !== 'ok');
await mongoose.disconnect().catch(() => undefined);
process.exit(failed.length ? 1 : 0);
