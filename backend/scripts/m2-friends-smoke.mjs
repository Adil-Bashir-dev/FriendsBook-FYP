import 'dotenv/config';
import mongoose from 'mongoose';

const API = process.env.SMOKE_API_URL || 'http://127.0.0.1:3000/api';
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
  const email = `m2_${label}_${stamp}@example.com`;
  await req('/auth/register', {
    method: 'POST',
    body: {
      fullName: `M2 ${label}`,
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
  };
}

const results = [];
const health = await req('/health');
results.push(['health', health.status, health.data.database?.status]);

const userA = await registerAndLogin('a');
const userB = await registerAndLogin('b');
results.push(['auth_users', userA.token && userB.token ? 'ok' : 'fail', 'two users']);

const unauth = await req('/friends/requests', {
  method: 'POST',
  body: { receiverId: userB.id },
});
results.push(['unauth_send', unauth.status, 'expected_401']);

const self = await req('/friends/requests', {
  method: 'POST',
  token: userA.token,
  body: { receiverId: userA.id },
});
results.push(['self_request', self.status, 'expected_400']);

const send = await req('/friends/requests', {
  method: 'POST',
  token: userA.token,
  body: { receiverId: userB.id },
});
results.push(['send_request', send.status, send.data.request?.id ? 'ok' : 'fail']);
const requestId = send.data.request?.id;

const dup = await req('/friends/requests', {
  method: 'POST',
  token: userA.token,
  body: { receiverId: userB.id },
});
results.push(['duplicate_request', dup.status, 'expected_409']);

const acceptBySender = await req(`/friends/requests/${requestId}/accept`, {
  method: 'POST',
  token: userA.token,
});
results.push(['accept_by_sender', acceptBySender.status, 'expected_403']);

const accept = await req(`/friends/requests/${requestId}/accept`, {
  method: 'POST',
  token: userB.token,
});
results.push(['accept_request', accept.status, accept.data.message ? 'ok' : 'fail']);

const friendsA = await req('/friends', { token: userA.token });
const friendsB = await req('/friends', { token: userB.token });
const aHasB = (friendsA.data.friends || []).some((f) => f.id === userB.id);
const bHasA = (friendsB.data.friends || []).some((f) => f.id === userA.id);
results.push(['friends_lists', aHasB && bHasA ? 'ok' : 'fail', 'mutual']);

const follow = await req(`/users/${userB.id}/follow`, {
  method: 'POST',
  token: userA.token,
});
results.push(['follow', follow.status, follow.data.message ? 'ok' : 'fail']);

const following = await req(`/users/${userA.id}/following`, { token: userA.token });
const followers = await req(`/users/${userB.id}/followers`, { token: userB.token });
results.push([
  'follow_lists',
  (following.data.following || []).some((u) => u.id === userB.id) &&
  (followers.data.followers || []).some((u) => u.id === userA.id)
    ? 'ok'
    : 'fail',
  'ok',
]);

const unfollow = await req(`/users/${userB.id}/follow`, {
  method: 'DELETE',
  token: userA.token,
});
results.push(['unfollow', unfollow.status, unfollow.data.message ? 'ok' : 'fail']);

// Decline flow with a third user
const userC = await registerAndLogin('c');
const send2 = await req('/friends/requests', {
  method: 'POST',
  token: userA.token,
  body: { receiverId: userC.id },
});
const reject = await req(`/friends/requests/${send2.data.request.id}/reject`, {
  method: 'POST',
  token: userC.token,
});
results.push(['reject_deletes', reject.status, reject.data.message ? 'ok' : 'fail']);
const remaining = await mongoose.connection
  .collection('friendrequests')
  .findOne({ _id: new mongoose.Types.ObjectId(send2.data.request.id) });
results.push(['reject_record_gone', remaining ? 'fail' : 'ok', 'deleted']);

const search = await req(`/users/search?q=M2%20b`, { token: userA.token });
results.push([
  'search_users',
  search.status === 200 && (search.data.users || []).length >= 1 ? 'ok' : 'fail',
  'ok',
]);

const profile = await req(`/users/${userB.id}`, { token: userA.token });
results.push([
  'profile_relationship',
  profile.data.relationship?.isFriend ? 'ok' : 'fail',
  'friend_state',
]);

await mongoose.disconnect();
for (const row of results) console.log(row.join(' | '));
