# FriendsBook — Environment Variables

**Never commit real secrets.** Values below are formats/examples only.  
Sources: `backend/.env.example`, `frontend/.env.example`, `backend/src/config/configuration.ts`, frontend `api.js` / `socket.js`.

---

## Backend (`backend/.env`)

| Name | Used by | Purpose | Required? | Example format |
|------|---------|---------|-----------|----------------|
| `PORT` | `configuration.ts`, `main.ts` | HTTP listen port | Optional (default 3000) | `3000` |
| `MONGODB_URI` | DatabaseModule | Atlas/local Mongo connection | **Yes** | `mongodb+srv://USER:PASS@HOST/?appName=FriendsBook` |
| `JWT_ACCESS_SECRET` | Auth/JWT | Sign/verify access tokens | **Yes** | long random hex/string |
| `JWT_REFRESH_SECRET` | Auth/JWT | Sign/verify refresh tokens | **Yes** | different long random |
| `JWT_ACCESS_EXPIRES_IN` | Auth | Access TTL | Optional | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | Auth | Refresh TTL | Optional | `7d` |
| `OTP_EXPIRES_IN_MS` | Auth OTP | OTP lifetime ms | Optional | `600000` |
| `MAX_FAILED_LOGIN_ATTEMPTS` | Auth lockout | Attempts before lock | Optional | `5` |
| `ACCOUNT_LOCKOUT_DURATION_MS` | Auth lockout | Lock duration | Optional | `900000` |
| `SMTP_HOST` | MailService | SMTP server | Needed for real email | `smtp.example.com` |
| `SMTP_PORT` | MailService | SMTP port | Optional | `587` |
| `SMTP_USER` | MailService | SMTP username | If SMTP auth required | `apikey-or-user` |
| `SMTP_PASS` | MailService | SMTP password | If SMTP auth required | `***` |
| `MAIL_FROM` | MailService | From header | Optional | `FriendsBook <noreply@example.com>` |
| `GOOGLE_CLIENT_ID` | GoogleStrategy | OAuth client | For Google login | `….apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | GoogleStrategy | OAuth secret | For Google login | `***` |
| `GOOGLE_CALLBACK_URL` | GoogleStrategy | OAuth redirect to API | For Google login | `http://localhost:3000/api/auth/google/callback` |
| `FRONTEND_URL` | Auth Google redirect | Where browser returns after Google | Recommended | `http://localhost:5173` |
| `MEDIA_PUBLIC_BASE_URL` | MediaService | Public base for `/uploads/…` URLs | Recommended in prod | `http://localhost:3000` |
| `AI_MODERATION_PROVIDER` | ModerationModule | `mock` or `external` | Optional | `mock` |
| `AI_MODERATION_TIMEOUT_MS` | ModerationService | Provider timeout | Optional | `3000` |
| `AI_MODERATION_CONFIDENCE_THRESHOLD` | ModerationService | Score cutoff | Optional | `70` |
| `AI_MODERATION_API_URL` | External provider stub | Reserved | Optional | `https://…` |
| `AI_MODERATION_API_KEY` | External provider stub | Reserved | Optional | `***` |
| `MARKETPLACE_PROVIDER` | MarketplaceModule | `mock` or `external` | Optional | `mock` |

### Smoke-only (not in `.env.example`, used by scripts)

| Name | Purpose | Example |
|------|---------|---------|
| `SMOKE_API_URL` | Override API base for smoke | `http://127.0.0.1:3000/api` |
| `SMOKE_SOCKET_URL` | Override socket origin for smoke | `http://127.0.0.1:3000` |

---

## Frontend (`frontend/.env`)

Vite exposes only variables prefixed with `VITE_`. They are **inlined at build time**.

| Name | Used by | Purpose | Required? | Example |
|------|---------|---------|-----------|---------|
| `VITE_API_URL` | `services/api.js` | REST base including `/api` | Optional (default localhost) | `http://localhost:3000/api` |
| `VITE_SOCKET_URL` | `services/socket.js` | Socket.io origin (no `/api`) | Optional | `http://localhost:3000` |

---

## Where configured

| Environment | Files |
|-------------|-------|
| Local backend | `backend/.env` (gitignored) |
| Local frontend | `frontend/.env` (optional) |
| Templates | `backend/.env.example`, `frontend/.env.example` |
| Code defaults | `backend/src/config/configuration.ts`, frontend service defaults |

---

## Security notes

- Do not put JWT/SMTP/Google/AI secrets in `VITE_*` variables.
- Rotate secrets if they appear in chat logs or screenshots.
- Production Google callback and `FRONTEND_URL` must match deployed URLs.
