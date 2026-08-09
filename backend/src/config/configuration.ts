import { OTP_EXPIRY_MS } from '../common/constants/auth.constants';

export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  mongodbUri: process.env.MONGODB_URI ?? '',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  },
  otp: {
    // Single configured OTP expiry used by registration and password-reset flows.
    expiresInMs: parseInt(
      process.env.OTP_EXPIRES_IN_MS ?? String(OTP_EXPIRY_MS),
      10,
    ),
  },
  auth: {
    // UC-2: lock after 5 consecutive failed attempts; duration = 15 minutes
    maxFailedLoginAttempts: parseInt(
      process.env.MAX_FAILED_LOGIN_ATTEMPTS ?? '5',
      10,
    ),
    lockoutDurationMs: parseInt(
      process.env.ACCOUNT_LOCKOUT_DURATION_MS ?? String(15 * 60 * 1000),
      10,
    ),
  },
  mail: {
    host: process.env.SMTP_HOST ?? '',
    port: parseInt(process.env.SMTP_PORT ?? '587', 10),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.MAIL_FROM ?? 'FriendsBook <noreply@friendsbook.local>',
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    callbackUrl:
      process.env.GOOGLE_CALLBACK_URL ??
      'http://localhost:3000/api/auth/google/callback',
  },
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  media: {
    publicBaseUrl:
      process.env.MEDIA_PUBLIC_BASE_URL ??
      `http://localhost:${process.env.PORT ?? '3000'}`,
  },
});
