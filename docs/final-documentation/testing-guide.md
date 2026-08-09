# FriendsBook — Testing Guide

---

## 1. What exists today

| Layer | Tooling | Location |
|-------|---------|----------|
| Backend unit tests | Jest + Nest testing | `backend/src/**/*.spec.ts` |
| Backend e2e scaffold | Jest e2e config | `backend/test/` |
| Smoke scripts | Node ESM scripts | `backend/scripts/m1`…`m8-*.mjs` |
| Frontend automated tests | **None** | — |
| Frontend lint | oxlint | `npm run lint` in frontend |

---

## 2. Backend unit tests

```bash
cd backend
npm test
# or
npx jest --runInBand --forceExit
```

Known suites include:

- `auth.service.spec.ts`
- `friends.service.spec.ts`
- `notifications.service.spec.ts`
- `posts.service.spec.ts`
- `reels.service.spec.ts`
- `stories.service.spec.ts`
- `moderation.service.spec.ts`
- `chat.service.spec.ts`
- `marketplace.service.spec.ts`
- `health.controller.spec.ts`

These mock Mongoose models / providers — they do **not** require Atlas for the unit suite.

---

## 3. Smoke tests (integration-ish)

Require a **running** backend with real MongoDB (and usually SMTP bypass via reading OTP from DB inside the script).

```bash
cd backend
npm run start:dev
# other terminal:
node scripts/m1-auth-smoke.mjs
node scripts/m2-friends-smoke.mjs
# …
node scripts/m8-marketplace-smoke.mjs
```

Optional:

```bash
set SMOKE_API_URL=http://127.0.0.1:3000/api
set SMOKE_SOCKET_URL=http://127.0.0.1:3000
```

| Script | Focus |
|--------|-------|
| m1-auth-smoke | Register/login/OTP paths |
| m2-friends-smoke | Friend requests / follow |
| m3-notifications-smoke | Notifications |
| m4-content-smoke | Posts/feed/media |
| m5-moderation-smoke | Moderation outcomes |
| m6-stories-smoke | Stories |
| m7-chat-smoke | Socket chat / presence |
| m8-marketplace-smoke | Marketplace REST |

---

## 4. API testing (manual)

Use Postman/Insomnia/Thunder Client:

1. `POST /api/auth/register` → read OTP from email or Atlas `otps`.
2. Verify + login → copy `accessToken`.
3. Call protected routes with Bearer token.
4. For multipart: post form-data to `/posts`, `/stories`, `/conversations/media`.

---

## 5. Authentication testing checklist

- [ ] Register new email
- [ ] Reject weak password
- [ ] Verify OTP success/fail
- [ ] Login success
- [ ] Lockout after 5 bad passwords
- [ ] Refresh token rotation (`/auth/refresh`)
- [ ] Logout clears refresh
- [ ] Google OAuth (if credentials configured)
- [ ] Password reset flow

---

## 6. Database testing

- Inspect collections in Atlas after each flow.
- Confirm TTL: OTP docs disappear after expiry; stories after ~24h; marketplace cache after 1h.
- Confirm soft-deleted posts disappear from `/feed` but may still exist with `isDeleted: true`.

---

## 7. Socket.io testing

- Two browsers (or normal + private window), two friend accounts.
- Verify message delivery, typing, online/offline, seen ticks.
- Or run `m7-chat-smoke.mjs`.

---

## 8. AI moderation testing

- With `AI_MODERATION_PROVIDER=mock`, create content containing mock-unsafe markers/keywords.
- Confirm rejection feedback in UI.
- Confirm safe content appears in feed.
- Run `m5-moderation-smoke.mjs`.

---

## 9. Marketplace testing

- Login → `/marketplace`
- Category pills, search, trending, detail modal, external link disclaimer
- Unauthenticated `/api/marketplace/ads` → 401
- Run `m8-marketplace-smoke.mjs`

---

## 10. Final FYP manual E2E checklist

1. [ ] Landing page loads; Login / Get Started work  
2. [ ] Register + OTP + login  
3. [ ] Update nothing required — create second user  
4. [ ] Send/accept friend request; follow someone  
5. [ ] Create text/image post; like; comment  
6. [ ] Report a post (observe moderation path)  
7. [ ] Upload story; view as friend; check viewers as owner  
8. [ ] Open Messages; send text + image; verify delivered/seen  
9. [ ] Receive notification (friend request / message)  
10. [ ] Browse marketplace ads; open detail; external CTA  
11. [ ] Logout; refresh protection on `/app`  
12. [ ] Backend `npm test` green  
13. [ ] Frontend `npm run build` green  
14. [ ] Backend `npm run build` green  

---

## 11. Gaps to disclose honestly

- No frontend unit/e2e suite.
- Soft-delete 30-day purge job not automated.
- External AI and marketplace providers are stubs.
- Reel publish blocked by moderation video policy.
