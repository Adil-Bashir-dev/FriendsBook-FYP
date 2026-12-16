# FriendsBook — API Reference

Base URL (local default): `http://localhost:3000/api`  
Auth header: `Authorization: Bearer <accessToken>`  
Source: Nest controllers under `backend/src/modules/**`.

Static media (not under `/api`): `GET /uploads/:filename`

---

## Conventions

- Validation errors: HTTP 400 (class-validator / BadRequestException)
- Unauthorized: 401
- Forbidden: 403
- Not found: 404
- Conflict: 409
- Too many requests (marketplace limiter): 429
- Service unavailable (e.g. marketplace external stub): 503

Response shapes below are descriptive of current services (field names may be nested under DTOs).

---

## Health

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| GET | `/health` | No | Liveness check |

**Controller:** `health.controller.ts`

---

## Authentication

**Controller:** `auth.controller.ts` · **Service:** `auth.service.ts`

| Method | Endpoint | Auth | Body / notes |
|--------|----------|------|--------------|
| POST | `/auth/register` | No | `fullName`, `email`, `password`, `confirmPassword` → sends OTP |
| POST | `/auth/verify-otp` | No | `email`, `otp` → creates user |
| POST | `/auth/resend-otp` | No | `email`, `purpose` (`registration`\|`password_reset`) |
| POST | `/auth/login` | No | `email`, `password` → `{ accessToken, refreshToken, user }` |
| POST | `/auth/forgot-password` | No | `email` |
| POST | `/auth/reset-password` | No | `email`, `otp`, `newPassword`, `confirmPassword` |
| POST | `/auth/refresh` | No | `refreshToken` → new token pair |
| POST | `/auth/logout` | Yes | Clears refresh hash |
| GET | `/auth/google` | Google | Redirect to Google |
| GET | `/auth/google/callback` | Google | Redirects to frontend with tokens in query |

**Errors:** weak password, OTP invalid/expired, lockout, wrong credentials, Google-only password login blocked.

---

## Users

**Controller:** `users.controller.ts`

| Method | Endpoint | Auth | Params |
|--------|----------|------|--------|
| GET | `/users/me` | Yes | Current user public profile |
| GET | `/users/search` | Yes | Query `q` (required), `limit?` |
| GET | `/users/:id` | Yes | User + relationship state |
| GET | `/users/:id/followers` | Yes | |
| GET | `/users/:id/following` | Yes | |
| POST | `/users/:id/follow` | Yes | |
| DELETE | `/users/:id/follow` | Yes | |

**Note:** `PATCH /users/me` for profile update is **planned in docs** but **not implemented** as an endpoint.

---

## Friends

**Controller:** `friends.controller.ts`

| Method | Endpoint | Auth | Body/Query |
|--------|----------|------|------------|
| POST | `/friends/requests` | Yes | `{ receiverId }` |
| GET | `/friends/requests` | Yes | `direction=incoming\|outgoing\|all` |
| POST | `/friends/requests/:id/accept` | Yes | |
| POST | `/friends/requests/:id/reject` | Yes | |
| DELETE | `/friends/requests/:id` | Yes | Cancel outgoing |
| GET | `/friends` | Yes | Accepted friends list |

---

## Notifications

**Controller:** `notifications.controller.ts`

| Method | Endpoint | Auth | Query |
|--------|----------|------|-------|
| GET | `/notifications` | Yes | `limit?`, `skip?` |
| PATCH | `/notifications/:id/read` | Yes | |
| PATCH | `/notifications/read-all` | Yes | |
| DELETE | `/notifications` | Yes | Clear all for user |

Realtime complement: socket event `notification:new`.

---

## Posts, comments, reactions, reports

**Controller:** `posts.controller.ts`

| Method | Endpoint | Auth | Body / files |
|--------|----------|------|--------------|
| POST | `/posts` | Yes | multipart `media` (≤10), fields `content`, `durationSeconds?` |
| DELETE | `/posts/:id` | Yes | Soft delete (owner) |
| PUT | `/posts/:id/reaction` | Yes | `{ reaction: 'like' \| 'love' \| 'smile' }`; adds or switches |
| DELETE | `/posts/:id/reaction` | Yes | Removes the reaction |
| POST | `/posts/:id/like` | Yes | Same as reacting with `like` |
| POST | `/posts/:id/dislike` | Yes | |
| GET | `/posts/:id/comments` | Yes | |
| POST | `/posts/:id/comments` | Yes | `{ content }` |
| POST | `/posts/:id/report` | Yes | `{ reason }` |

Moderation may reject create/comment with structured error.

---

## Feed

**Controller:** `feed.controller.ts`

| Method | Endpoint | Auth | Query |
|--------|----------|------|-------|
| GET | `/feed` | Yes | `limit?`, `skip?` |

Returns composed feed items (posts; reels may appear depending on service composition).

---

## Reels

**Controller:** `reels.controller.ts`

| Method | Endpoint | Auth | Body / files |
|--------|----------|------|--------------|
| POST | `/reels` | Yes | multipart `video`, `caption`, `durationSeconds?` |
| GET | `/reels` | Yes | `limit?`, `skip?` |
| POST | `/reels/:id/like` | Yes | |
| POST | `/reels/:id/view` | Yes | |

**Limitation:** Moderation currently **blocks video/reel publish** (policy in `ModerationService`).

---

## Stories

**Controller:** `stories.controller.ts`

| Method | Endpoint | Auth | Notes |
|--------|----------|------|-------|
| GET | `/stories` | Yes | Visible rings for audience |
| POST | `/stories` | Yes | multipart `media` (JPG/PNG) |
| GET | `/stories/:id` | Yes | Records view |
| GET | `/stories/:id/viewers` | Yes | Owner-oriented viewers list |

---

## Chat (REST)

**Controller:** `chat.controller.ts`  
Message **send** is primarily Socket.io (`chat:send`), not REST.

| Method | Endpoint | Auth | Notes |
|--------|----------|------|-------|
| GET | `/conversations` | Yes | List with unread |
| POST | `/conversations` | Yes | `{ friendId }` get-or-create |
| GET | `/conversations/:id/messages` | Yes | `before?`, `limit?` cursor pagination |
| POST | `/conversations/media` | Yes | multipart `image` → `{ imageUrl }` |

---

## Moderation

**Controller:** `moderation.controller.ts`

| Method | Endpoint | Auth | Notes |
|--------|----------|------|-------|
| GET | `/moderation/status/:contentId` | Yes | Owner-only status |

Primary moderation is **internal** during create flows (not a public “moderate” POST).

---

## Marketplace

**Controller:** `marketplace.controller.ts`

| Method | Endpoint | Auth | Query |
|--------|----------|------|-------|
| GET | `/marketplace/ads` | Yes | `category?`, `location?`, `page?`, `limit?` |
| GET | `/marketplace/ads/search` | Yes | `q?`, `category?`, `location?`, `page?`, `limit?` |
| GET | `/marketplace/trending` | Yes | |
| GET | `/marketplace/ads/:externalId` | Yes | Ad detail |

Responses include ads array, personalization meta, disclaimer, cache flags. Rate limited (~100 provider calls/user/minute).

**No** POST/PATCH/DELETE listing endpoints exist.

---

## Related Socket events (not REST)

See `realtime-chat-guide.md` for `chat:*`, `notification:new`, `feed:new_post`, `story:new`, `reaction:update`, `presence:update`.
