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
    uploadDir: process.env.MEDIA_UPLOAD_DIR ?? '',
  },
  content: {
    softDeletePurgeMs: parseInt(
      process.env.CONTENT_SOFT_DELETE_PURGE_MS ?? String(30 * 24 * 60 * 60 * 1000),
      10,
    ),
  },
  moderation: {
    // D1=B: mock (default) | external (adapter stub)
    provider: process.env.AI_MODERATION_PROVIDER ?? 'mock',
    // D3=C: default 3000ms (PER-3)
    timeoutMs: parseInt(process.env.AI_MODERATION_TIMEOUT_MS ?? '3000', 10),
    // D13=A
    confidenceThreshold: parseInt(
      process.env.AI_MODERATION_CONFIDENCE_THRESHOLD ?? '70',
      10,
    ),
    // Reserved for future real provider (server-side only)
    apiUrl: process.env.AI_MODERATION_API_URL ?? '',
    apiKey: process.env.AI_MODERATION_API_KEY ?? '',
    /** When true, reel/video uploads are sent to the configured provider (not mock-only caption rules). */
    videoEnabled:
      (process.env.AI_MODERATION_VIDEO_ENABLED ?? 'false').toLowerCase() ===
      'true',
    // AI_MODERATION_PROVIDER=openai: OpenAI moderation API (text + images; video via sampled frames).
    openaiApiKey: process.env.OPENAI_API_KEY ?? '',
    openaiModel: process.env.OPENAI_MODERATION_MODEL ?? 'omni-moderation-latest',
    /** Time limit when images or video frames are checked (text-only uses timeoutMs). */
    mediaTimeoutMs: parseInt(process.env.AI_MODERATION_MEDIA_TIMEOUT_MS ?? '60000', 10),
    /** Frames sampled evenly across each video. */
    videoFrames: parseInt(process.env.AI_MODERATION_VIDEO_FRAMES ?? '6', 10),
    /** Severe categories at or above this score (0-100) suspend the account. */
    suspendThreshold: parseInt(process.env.AI_MODERATION_SUSPEND_THRESHOLD ?? '70', 10),
    /** How often content held because the provider failed is checked again. */
    retryIntervalMs: parseInt(process.env.AI_MODERATION_RETRY_INTERVAL_MS ?? '120000', 10),
  },
  // Sorts posts and reels into topics; separate from moderation. Any OpenAI-compatible API works.
  categorization: {
    apiUrl: process.env.AI_CATEGORY_API_URL || 'https://api.openai.com/v1',
    apiKey:
      process.env.AI_CATEGORY_API_KEY || process.env.OPENAI_API_KEY || '',
    model: process.env.AI_CATEGORY_MODEL || 'gpt-4o-mini',
    /** How often pending and failed items are picked up again. 0 turns the background run off. */
    retryIntervalMs: parseInt(
      process.env.AI_CATEGORY_RETRY_INTERVAL_MS ?? '60000',
      10,
    ),
  },
  marketplace: {
    // M8 D1=D: mock (default) | external (swappable stub)
    provider: process.env.MARKETPLACE_PROVIDER ?? 'mock',
  },
  safepay: {
    // Server-side only. Never expose these to the React app.
    apiKey: process.env.SAFEPAY_API_KEY ?? '',
    secretKey: process.env.SAFEPAY_SECRET_KEY ?? '',
    webhookSecret: process.env.SAFEPAY_WEBHOOK_SECRET ?? '',
    environment: process.env.SAFEPAY_ENVIRONMENT ?? 'sandbox',
    apiBase: process.env.SAFEPAY_API_BASE ?? 'https://sandbox.api.getsafepay.com',
    returnUrl:
      process.env.SAFEPAY_RETURN_URL ??
      `http://localhost:${process.env.PORT ?? '3000'}/api/marketplace/payments/safepay/return`,
    cancelUrl:
      process.env.SAFEPAY_CANCEL_URL ??
      `http://localhost:${process.env.PORT ?? '3000'}/api/marketplace/payments/safepay/cancel`,
  },
});

