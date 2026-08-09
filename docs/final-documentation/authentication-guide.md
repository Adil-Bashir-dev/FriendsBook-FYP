# FriendsBook — Authentication Guide

Describes the **current code** in `backend/src/modules/auth` and `frontend/src/features/auth`.

---

## 1. Overview

| Mechanism | Status |
|-----------|--------|
| Email + password registration | Implemented |
| Email OTP verification | Implemented |
| JWT access + refresh | Implemented |
| Password reset OTP | Implemented |
| Failed-login lockout | Implemented |
| Google OAuth | Implemented (needs credentials) |
| Frontend silent refresh on expiry | **Not implemented** |

---

## 2. Registration

1. `POST /api/auth/register` with `fullName`, `email`, `password`, `confirmPassword`.
2. Password rules (`password.util.ts`): length ≥ 8, upper, lower, digit, special.
3. Password hashed with **bcrypt cost factor 10**.
4. OTP (6 digits) stored in `Otp` collection with purpose `registration`; pending `fullName`/`passwordHash` on OTP doc.
5. Email sent via `MailService` (SMTP).
6. User document is created on successful `POST /api/auth/verify-otp`.
7. Frontend then expects user to **login** (VerifyOtp flow navigates toward login).

**OTP expiry (actual):** `OTP_EXPIRES_IN_MS` default **600000 ms (10 minutes)** for both registration and password reset (`configuration.ts`).

---

## 3. Login

`POST /api/auth/login`

- Validates credentials.
- Google-only accounts (no password) cannot use password login.
- On failure: increments `failedLoginAttempts`; after **5** failures sets `lockUntil` for **15 minutes** (`ACCOUNT_LOCKOUT_DURATION_MS` default 900000).
- On success: returns `accessToken`, `refreshToken`, user; stores **bcrypt hash** of refresh token on user.

---

## 4. JWT

| Token | Env | Default expiry | Payload |
|-------|-----|----------------|---------|
| Access | `JWT_ACCESS_SECRET`, `JWT_ACCESS_EXPIRES_IN` | `15m` | `sub`, `email`, `role` |
| Refresh | `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN` | `7d` | `sub` |

Protected routes use `JwtAuthGuard` + `JwtStrategy` → `req.user = { userId, email, role }`.

---

## 5. Refresh and logout

- `POST /api/auth/refresh` with `{ refreshToken }` verifies JWT, compares hash, **rotates** tokens.
- `POST /api/auth/logout` (JWT) clears `refreshTokenHash`.

**Frontend:** stores refresh token in `localStorage` (`fb_refresh_token`) but **does not call** `/auth/refresh` automatically when access expires. User must log in again after access token expiry unless you add that later.

---

## 6. Password reset

1. `POST /api/auth/forgot-password` `{ email }` — anti-enumeration friendly messaging.
2. OTP purpose `password_reset`.
3. `POST /api/auth/reset-password` with OTP + new password.
4. Clears refresh token and lockout counters.

---

## 7. Google OAuth

- `GET /api/auth/google` → Google consent.
- Callback `GET /api/auth/google/callback` (Passport).
- Redirects to `{FRONTEND_URL}/auth/google/callback?accessToken=…&refreshToken=…`.
- Frontend `GoogleCallbackPage` persists session and loads `/users/me`.

Env: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `FRONTEND_URL`.

If Google env is empty, strategy uses placeholder client id/secret strings — OAuth will not work until configured.

---

## 8. Frontend auth state

File: `frontend/src/features/auth/authSlice.js`

| Key | Storage |
|-----|---------|
| accessToken | `localStorage.fb_access_token` |
| refreshToken | `localStorage.fb_refresh_token` |
| user | `localStorage.fb_user` (JSON) |

API calls pass Bearer access token. Socket connects with `auth: { token: accessToken }`.

Authenticated pages redirect to `/login` if no access token.

---

## 9. Security considerations (as implemented)

- Passwords hashed (bcrypt 10).
- Refresh tokens hashed at rest.
- ValidationPipe whitelist on DTOs.
- CORS currently `origin: true` (permissive — tighten for production).
- OTP in DB with TTL.
- No Admin role workflows (role defaults to `user`).

---

## 10. Conflicts with SRS / planning docs

| Topic | Docs (examples) | Current code |
|-------|-----------------|--------------|
| Password-reset OTP duration | Some SRS text mentions 1 hour | **10 minutes** shared `OTP_EXPIRES_IN_MS` |
| Login lockout duration | Some text 30 minutes | **15 minutes** default |
| Post-OTP auto-session | Some SDD mentions JWT on verify | Verify creates user; **login still required** in UX |
| Profile PATCH `/users/me` | In api-plan | **Not implemented** |

When in doubt for maintainers: **trust the code + `.env.example`**.
