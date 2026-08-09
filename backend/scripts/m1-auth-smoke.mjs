import 'dotenv/config';
import mongoose from 'mongoose';

const API = process.env.SMOKE_API_URL || 'http://127.0.0.1:3001/api';
const email = `m1test_${Date.now()}@example.com`;
const password = 'Strong1!x';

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

const results = [];

const health = await req('/health');
results.push(['health', health.status, health.data.database?.status]);

const reg = await req('/auth/register', {
  method: 'POST',
  body: {
    fullName: 'M1 Tester',
    email,
    password,
    confirmPassword: password,
  },
});
results.push(['register', reg.status, reg.data.message]);

await mongoose.connect(process.env.MONGODB_URI);
const otpDoc = await mongoose.connection.collection('otps').findOne({ email });
const regTtlMs = otpDoc?.expiresAt
  ? otpDoc.expiresAt.getTime() - Date.now()
  : null;
const regTtlOk =
  regTtlMs != null && regTtlMs >= 9 * 60 * 1000 && regTtlMs <= 10 * 60 * 1000;
results.push([
  'otp_fetched_from_db',
  otpDoc?.code ? 'yes' : 'no',
  otpDoc ? 'expires_set' : 'missing',
]);
results.push([
  'registration_otp_ttl_10_min',
  regTtlOk ? 'ok' : 'fail',
  regTtlMs != null ? `remaining_ms≈${Math.round(regTtlMs)}` : 'missing',
]);

const verify = await req('/auth/verify-otp', {
  method: 'POST',
  body: { email, otp: otpDoc.code },
});
results.push(['verify_otp', verify.status, verify.data.message]);

const login = await req('/auth/login', {
  method: 'POST',
  body: { email, password },
});
results.push([
  'login',
  login.status,
  login.data.accessToken ? 'token_issued' : login.data.message,
]);
const access = login.data.accessToken;

const me = await req('/users/me', { token: access });
results.push([
  'users_me',
  me.status,
  me.data.email === email ? 'email_match' : 'fail',
]);

const noAuth = await req('/users/me');
results.push(['users_me_no_token', noAuth.status, 'expected_401']);

const forgot = await req('/auth/forgot-password', {
  method: 'POST',
  body: { email },
});
results.push(['forgot_password', forgot.status, forgot.data.message ? 'ok' : 'fail']);

const resetOtpDoc = await mongoose.connection
  .collection('otps')
  .findOne({ email, purpose: 'password_reset' });
const resetTtlMs = resetOtpDoc?.expiresAt
  ? resetOtpDoc.expiresAt.getTime() - Date.now()
  : null;
const resetTtlOk =
  resetTtlMs != null &&
  resetTtlMs >= 9 * 60 * 1000 &&
  resetTtlMs <= 10 * 60 * 1000;
results.push([
  'password_reset_otp_ttl_10_min',
  resetTtlOk ? 'ok' : 'fail',
  resetTtlMs != null ? `remaining_ms≈${Math.round(resetTtlMs)}` : 'missing',
]);
const newPass = 'Strong2!x';
const reset = await req('/auth/reset-password', {
  method: 'POST',
  body: {
    email,
    otp: resetOtpDoc.code,
    newPassword: newPass,
    confirmPassword: newPass,
  },
});
results.push([
  'reset_password',
  reset.status,
  reset.data.message ? 'ok' : 'fail',
]);

const login2 = await req('/auth/login', {
  method: 'POST',
  body: { email, password: newPass },
});
results.push([
  'login_after_reset',
  login2.status,
  login2.data.accessToken ? 'token' : 'fail',
]);

const email2 = `m1exp_${Date.now()}@example.com`;
await req('/auth/register', {
  method: 'POST',
  body: {
    fullName: 'Expire',
    email: email2,
    password,
    confirmPassword: password,
  },
});
await mongoose.connection.collection('otps').updateOne(
  { email: email2 },
  { $set: { expiresAt: new Date(Date.now() - 1000) } },
);
const expiredOtp = await mongoose.connection
  .collection('otps')
  .findOne({ email: email2 });
const verifyExpired = await req('/auth/verify-otp', {
  method: 'POST',
  body: { email: email2, otp: expiredOtp.code },
});
results.push([
  'otp_expiry',
  verifyExpired.status,
  String(verifyExpired.data.message || '')
    .toLowerCase()
    .includes('expired')
    ? 'expired_ok'
    : JSON.stringify(verifyExpired.data),
]);

const email3 = `m1lock_${Date.now()}@example.com`;
await req('/auth/register', {
  method: 'POST',
  body: {
    fullName: 'Lock',
    email: email3,
    password,
    confirmPassword: password,
  },
});
const lockOtp = await mongoose.connection
  .collection('otps')
  .findOne({ email: email3 });
await req('/auth/verify-otp', {
  method: 'POST',
  body: { email: email3, otp: lockOtp.code },
});

let lockStatus = null;
let lockMsg = '';
for (let i = 0; i < 5; i += 1) {
  const r = await req('/auth/login', {
    method: 'POST',
    body: { email: email3, password: 'Wrong1!' },
  });
  lockStatus = r.status;
  lockMsg = r.data.message || '';
}
results.push([
  'lockout_after_5',
  lockStatus,
  String(lockMsg).toLowerCase().includes('locked') ? 'locked_ok' : lockMsg,
]);

const google = await fetch(`${API}/auth/google`, { redirect: 'manual' });
results.push([
  'google_oauth_unconfigured',
  google.status,
  google.status === 503 ? 'service_unavailable_ok' : `status_${google.status}`,
]);

await mongoose.disconnect();

for (const row of results) {
  console.log(row.join(' | '));
}
