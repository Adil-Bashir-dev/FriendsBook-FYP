# FriendsBook — API Plan

**Source of truth:** SRS use cases + functional requirements, SDD controllers/gateway/algorithms  
**Status:** Planning only (no controllers/services implemented)  
**Date:** 2026-08-09

---

## 1. API Style

FriendsBook exposes:

1. **REST API** — request/response CRUD and orchestration (auth, profiles, posts, stories, friends, marketplace, notifications history, moderation outcomes)
2. **Socket.io events** — real-time chat, presence, typing, live notifications, feed/story push events

Base assumptions (documented constraints):
- JWT Bearer access token on protected endpoints (SEC-3)
- Access token TTL 15 minutes; refresh token 7 days with rotation (UC-2)
- JSON payloads; media via multipart upload to backend → cloud storage URL persistence

> Exact URL prefix (e.g. `/api/v1`) is an implementation detail not fixed in docs; plan assumes `/api`.

---

## 2. Authentication Requirements (API view)

| Capability | Mechanism | Source |
|------------|-----------|--------|
| Register | email/password → OTP email → verify → account | UC-1, FR-AU-1, FR-AU-3 |
| Google register/login | OAuth 2.0 | FR-AU-2 |
| Login | email/password → access + refresh JWT | FR-AU-4 |
| Password reset | email → OTP → new password | FR-AU-5, UC-2 alt |
| Session refresh | refresh token rotation | UC-2 BR |
| Lockout | after repeated failed logins | UC-2 / SEC-4 (duration conflict) |
| Password rules | ≥8 chars, upper, lower, number, special | UC-1/UC-2 BR |
| OTP rules | 6-digit; registration expiry 10 minutes | FR-AU-1/3, UC-1 |

Public endpoints (SEC-3 exceptions): login, register, password reset (and Google OAuth callbacks as needed).

---

## 3. REST Endpoint Plan (Proposed)

Endpoints are derived from documented behaviors. Paths are proposed planning contracts, not implemented code.

### 3.1 Auth (`Auth` controller)

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| POST | `/api/auth/register` | No | Start registration; send OTP | FR-AU-1, FR-AU-3 |
| POST | `/api/auth/verify-otp` | No | Verify OTP; create account | UC-1, SDD §9.2 |
| POST | `/api/auth/resend-otp` | No | Resend OTP | UC-1 E2 |
| POST | `/api/auth/login` | No | Email/password login | FR-AU-4 |
| POST | `/api/auth/google` | No | Google OAuth exchange/login | FR-AU-2 |
| POST | `/api/auth/refresh` | Refresh | Rotate tokens | UC-2 BR |
| POST | `/api/auth/logout` | Yes | Invalidate refresh session | SEC-10 |
| POST | `/api/auth/forgot-password` | No | Send reset OTP | FR-AU-5 |
| POST | `/api/auth/reset-password` | No | Verify OTP + set password | FR-AU-5 |

### 3.2 Users (`User` controller)

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| GET | `/api/users/me` | Yes | Current profile | Auth foundation |
| PATCH | `/api/users/me` | Yes | Update profile (bio, location, interests, picture) | Marketplace personalization deps |
| GET | `/api/users/:id` | Yes | Public/friend profile view | UC-6, Screen 9 |
| GET | `/api/users/search` | Yes | Search users | SDD nav search |

### 3.3 Friends & Social Graph

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| POST | `/api/friends/requests` | Yes | Send friend request | FR-SG-1 |
| POST | `/api/friends/requests/:id/accept` | Yes | Accept | FR-SG-2 |
| POST | `/api/friends/requests/:id/reject` | Yes | Reject | FR-SG-2 |
| DELETE | `/api/friends/requests/:id` | Yes | Cancel sent request | UC-6.2 |
| GET | `/api/friends/requests` | Yes | Incoming/outgoing lists | UC-6 |
| GET | `/api/friends` | Yes | Friends list | Chat preconditions |
| POST | `/api/users/:id/follow` | Yes | Follow | FR-SG-3 |
| DELETE | `/api/users/:id/follow` | Yes | Unfollow | FR-SG-3 |
| GET | `/api/users/:id/followers` | Yes | Followers list | Screen 9 |
| GET | `/api/users/:id/following` | Yes | Following list | Screen 9 |

> Block/report-user actions appear in SDD UI objects but lack dedicated FR identifiers — treat as open decision.

### 3.4 Posts, Comments, Reactions, Reels

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| GET | `/api/feed` | Yes | Unified posts/reels feed | FR-NF-2 |
| POST | `/api/posts` | Yes | Create post (AI moderated) | FR-PC-1, FR-AM-1/3 |
| DELETE | `/api/posts/:id` | Yes | Soft-delete own post | FR-PC-2 |
| POST | `/api/posts/:id/like` | Yes | Like toggle | FR-PC-4 |
| POST | `/api/posts/:id/dislike` | Yes | Dislike toggle | FR-PC-4 |
| POST | `/api/posts/:id/report` | Yes | Report → moderation queue / AI re-scan | FR-PC-3 |
| GET | `/api/posts/:id/comments` | Yes | List comments | FR-PC-5 |
| POST | `/api/posts/:id/comments` | Yes | Add comment (AI moderated) | FR-PC-5, FR-AM-2 |
| POST | `/api/reels` | Yes | Upload reel (AI moderated) | FR-PC-6, FR-AM-4 |
| GET | `/api/reels` | Yes | Reel listing/feed segment | FR-NF-2 |

### 3.5 Stories

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| GET | `/api/stories` | Yes | Active stories for connections | FR-ST-3 |
| POST | `/api/stories` | Yes | Upload story (AI moderated) | FR-ST-1, FR-AM-3 |
| GET | `/api/stories/:id` | Yes | View story; record viewer | FR-ST-3/4 |
| GET | `/api/stories/:id/viewers` | Yes | Owner-only viewer list | FR-ST-4 |

### 3.6 Chat (REST for history; realtime for delivery)

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| GET | `/api/conversations` | Yes | Conversation list | UC-5 |
| GET | `/api/conversations/:id/messages` | Yes | Paginated history | FR-RC-1/5 |
| POST | `/api/conversations/:id/messages` | Yes | Optional REST send fallback / image upload init | UC-5, FR-RC-4 |

Primary send path is Socket.io (`sendMessage` PDL), with persistence in MongoDB.

### 3.7 Notifications

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| GET | `/api/notifications` | Yes | List + badge support | FR-NF-1/3 |
| PATCH | `/api/notifications/:id/read` | Yes | Mark one read | Screen 11 |
| PATCH | `/api/notifications/read-all` | Yes | Mark all read | Screen 11 |
| DELETE | `/api/notifications` | Yes | Clear all (if kept) | Screen 11 |

### 3.8 Marketplace

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| GET | `/api/marketplace/ads` | Yes | Browse by category/location/interests | FR-MP-1/2 |
| GET | `/api/marketplace/ads/search` | Yes | Keyword search | FR-MP-4, UC-7.1 |
| GET | `/api/marketplace/trending` | Yes | Trending categories | FR-MP-4 |
| GET | `/api/marketplace/ads/:externalId` | Yes | Ad detail (external-sourced) | UC-7 |

Caching: server-side MarketplaceCache TTL 1 hour (FR-MP-3). No payment APIs.

### 3.9 Moderation

| Method | Path | Auth | Purpose | Req refs |
|--------|------|------|---------|----------|
| (internal service) | N/A | Server | Called during create post/comment/story/reel | FR-AM-* |
| GET | `/api/moderation/status/:contentId` | Yes | Optional status for pending content | UC-8 pending flows |

No admin moderation console endpoints (excluded scope).

---

## 4. Socket.io Event Plan

Gateway module (SDD §4.2.4). Event names are planning proposals mapped to documented behaviors.

### Connection / presence
| Event | Direction | Purpose | Refs |
|-------|-----------|---------|------|
| `connection` / auth handshake | C→S | Attach userId via JWT | SEC-3 spirit for sockets |
| `presence:update` | S→C | online/offline for friends | FR-RC-2 |
| `disconnect` handling | S | mark offline; queue delivery | UC-5.2 |

### Chat
| Event | Direction | Purpose | Refs |
|-------|-----------|---------|------|
| `chat:join` | C→S | Join conversation room | UC-5 |
| `chat:send` | C→S | Send text/image message | FR-RC-1/4, §9.4 |
| `chat:message` / `new_message` | S→C | Deliver message | UC-5 |
| `chat:status` | S→C | sent → delivered → seen | UC-5 BR-6 |
| `chat:typing` / `typing stop` | both | Typing indicator | FR-RC-3, §9.4 |
| `chat:reconnect-sync` | S→C | Pending messages after reconnect | UC-5.3, REL-3 |

### Notifications / social content
| Event | Direction | Purpose | Refs |
|-------|-----------|---------|------|
| `notification:new` | S→C | Real-time notification | FR-NF-3 |
| `feed:new_post` / `new_post` | S→C | Push to followers | UC-3 BR-7, §9.3 |
| `story:new` / `new story` | S→C | Story bar update | UC-4, §9.5 |
| `reaction:update` | S→C | Live like/dislike counts | UC-3.2 |

### Constraints
- Chat only between mutual friends (FR-SG-4)
- Typing hide timing conflict (2s vs 3s) — open decision
- Support ≥100 concurrent connections for evaluation (PER-6)
- Auto-reconnect within 5s with backoff (REL-3)

---

## 5. Cross-Cutting API Rules

### Validation / media
| Area | Rule | Source |
|------|------|--------|
| Post text | ≤2000 chars; not empty without media | FR-PC-1, UC-3 |
| Post media | ≤10 images OR 1 video; formats/size per FR-PC-1 (**conflicts with UC-3 50MB blanket**) | FR/UC |
| Story media | Image/video limits differ between UC-4 and FR-ST-1 | Open |
| Chat images | Size ≤10MB; format JPG/PNG (GIF disputed) | FR-RC-4 / UC-5 |
| Reel | MP4 ≤60s ≤50MB | FR-PC-6 |

### Moderation gate
All create content paths must call AI moderation before publish (UC-8 BR-1), except disputed REL-4 fallback behavior.

### Error response expectations (from use cases)
- Validation errors with plain language (USE-3)
- Auth failures / lockout messages (UC-2)
- Moderation blocked / under review messages (UC-8)
- Marketplace unavailable → cached fallback (UC-7.E1)
- Chat unavailable when Socket.io down (UC-5.E5)

### Security headers / policies
- HTTPS only in deployed env (SEC-5)
- CORS allowlist (SEC-8)
- Rate limit login attempts (SEC-4)
- Sanitize inputs (SEC-6)

---

## 6. External API Integrations

### 6.1 NodeMailer
- Registration OTP
- Welcome email
- Password reset OTP

### 6.2 Google OAuth
- Authorization code / token exchange
- Profile retrieval (`email`, name, picture, `googleId`)

### 6.3 AI Moderation API
- Text moderation for posts/comments
- Vision moderation for images/stories
- Video moderation for reels
- Returns verdict + confidence score
- Timeout/unavailable → pending queue behavior (UC-8) **vs** REL-4 keyword fallback conflict

### 6.4 Marketplace API
- Category browse, search, trending
- Cache responses ≤1 hour
- Rate awareness (FR-MP-3 mentions max 100 req/min/user)
- Outbound links only; no payments

### 6.5 Cloud storage
- Upload endpoints or signed upload flow for images/videos
- Store returned URLs in MongoDB fields

---

## 7. API Testing Requirements (Planning)

For each milestone delivering APIs:
- Happy-path integration tests for documented flows
- Auth negative tests (invalid token, expired OTP, lockout)
- Friendship gate tests for chat
- Moderation reject/pending tests (mocked AI API)
- Marketplace cache fallback tests (mocked external API)
- Socket.io tests for message delivery, typing, presence (where applicable)

Performance checks against PER-* are deferred to hardening/demo milestone unless mocked unit SLAs are practical earlier.

---

## 8. Traceability: Controllers vs SDD

| SDD controller domain | Planned REST/Socket coverage |
|-----------------------|------------------------------|
| Auth | §3.1 |
| User | §3.2 |
| Post | §3.4 (+ comments/reels) |
| Story | §3.5 |
| Chat | §3.6 + Socket §4 |
| Notification | §3.7 + Socket notifications |
| Marketplace | §3.8 |
| Moderation | §3.9 + internal service used by content APIs |

---

## 9. Open API Decisions

1. Whether message send is Socket-only or dual REST+Socket
2. Exact moderation status endpoint for end users
3. Whether block/report-user APIs are in scope
4. Google OAuth flow style (popup redirect vs server-side)
5. Media upload strategy (multipart through API vs direct-to-cloud signed URLs)
6. Resolution path for `NEEDS_REVIEW` without admin APIs
)
