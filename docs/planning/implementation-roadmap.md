# FriendsBook — Implementation Roadmap

**Source of truth:** FYP Proposal (cited), SRS v1.0, SDD v1.0  
**Status:** Planning only — do not implement application code in this stage  
**Date:** 2026-08-09  
**Process model:** Scrum / incremental sprints (SDD §2.1)

---

## 1. What the System Is (Understanding Summary)

FriendsBook is a **web-only** social networking FYP that unifies:

- Account registration/login (JWT, email OTP via NodeMailer, Google OAuth)
- Posts, comments, likes/dislikes, reels
- 24-hour stories with viewer lists
- Friend requests + follow/unfollow social graph
- Friends-only real-time chat (Socket.io) with presence and typing
- Notifications (persisted + real-time)
- Marketplace **browsing** via external ads APIs (no payments, no first-party listings)
- AI content moderation before publish (no Admin Dashboard)

Stack (documented): React.js + Tailwind + Redux Toolkit · NestJS/Node · MongoDB Atlas/Mongoose · Socket.io · JWT/OTP/Google OAuth · deploy via Vercel/Render/Netlify (assignment TBD).

---

## 2. Explicit Exclusions

Do not build in current scope:
- Admin Dashboard / admin role workflows
- Native mobile applications
- Payments / checkout / in-app transactions
- First-party marketplace inventory
- Advanced recommendation engines / enterprise-grade custom AI moderation stacks (CO-8)

---

## 3. Proposed Implementation Order (Dependency-Minimizing)

```text
M0 Foundation
 └─► M1 Auth & Users
      └─► M2 Friends & Follow Graph
           ├─► M3 Notifications (persist + sockets basic)
           │     └─► M4 Posts / Comments / Reactions / Reels (without live polish)
           │           └─► M5 AI Moderation integration (gate content APIs)
           │                 └─► M6 Stories (+ moderation reuse)
           │                       └─► M7 Real-Time Chat (needs friends)
           │                             └─► M8 Marketplace
           └─► M9 Hardening / NFR / integration polish
                 └─► M10 Deployment & demo readiness
```

**Why this order**
- Auth is foundation for every protected feature (SEC-3).
- Friends/follow must exist before friends-only chat and meaningful feed graph.
- Notifications are cross-cutting but can start after social events exist.
- Moderation must wrap content creation before stories/reels are considered complete.
- Chat depends on friendship checks (FR-SG-4).
- Marketplace is relatively independent after auth/profile location/interests exist — placed late to reduce early external-API risk.
- Deploy last after vertical slices work locally.

---

## 4. Module Dependency Map

| Module | Depends on |
|--------|------------|
| Auth/Users | MongoDB, NodeMailer, Google OAuth, JWT |
| Friends/Follow | Auth/Users |
| Notifications | Auth/Users; producers in Friends/Posts/Chat |
| Posts/Comments/Reels | Auth/Users; Follow graph for feed; media storage |
| AI Moderation | External AI API; ModerationQueue; content modules |
| Stories | Auth; Follow/Friends; Moderation; media storage; TTL |
| Chat | Auth; Friends acceptance; Socket.io; media (images) |
| Marketplace | Auth; User location/interests; external marketplace API; cache collection |
| Real-time fanout (feed/story/notify) | Socket.io gateway + producer modules |

```mermaid
flowchart TD
  Auth[M1 Auth Users] --> Friends[M2 Friends Follow]
  Auth --> Media[Media Storage Capability]
  Friends --> Notify[M3 Notifications]
  Friends --> Feed[M4 Posts Comments Reels]
  Media --> Feed
  Notify --> Feed
  Feed --> Mod[M5 AI Moderation]
  Mod --> Stories[M6 Stories]
  Friends --> Chat[M7 Chat]
  Notify --> Chat
  Auth --> Market[M8 Marketplace]
  Feed --> Hard[M9 Hardening]
  Stories --> Hard
  Chat --> Hard
  Market --> Hard
  Hard --> Deploy[M10 Deployment]
```

---

## 5. Proposed Folder Structure (Quick Reference)

See `architecture-plan.md` for full tree. Top level:

```text
FriendsBook/
  docs/ (+ docs/planning/)
  frontend/   # React + Tailwind + Redux Toolkit
  backend/    # NestJS + Socket.io + Mongoose
  shared/     # optional shared types/constants
```

---

## 6. Milestones

Each milestone is independently developable/testable once its dependencies exist.

---

### Milestone M0 — Project Foundation

**Objective**  
Establish monorepo skeleton, environments, and MongoDB Atlas connectivity without feature UI.

**Features**
- Repository structure (`frontend`, `backend`, `docs`, optional `shared`)
- NestJS app boots; React app boots
- Health check endpoint
- Shared lint/script conventions (team choice later)

**Backend work**
- NestJS bootstrap, config module pattern, health route
- MongoDB Atlas connection via Mongoose
- CORS skeleton, global validation pipe plan

**Frontend work**
- React + Tailwind + Redux Toolkit scaffold
- Routing shell (empty pages placeholders only when implementation starts)

**Database work**
- Create Atlas cluster/dev database
- Connection string strategy (no secrets committed)

**External services**
- MongoDB Atlas

**Testing requirements**
- Backend starts and connects to Atlas
- Frontend dev server renders shell
- Health check returns OK

**Expected result**
- Empty but runnable client/server wired to Atlas

---

### Milestone M1 — Authentication & User Management

**Objective**  
Deliver UC-1/UC-2 and FR-AU-1..5 secure account access.

**Features**
- Register + OTP verify + welcome email
- Login/logout; JWT access + refresh rotation
- Google OAuth register/login
- Password reset via email OTP
- Basic profile read/update (needed later for marketplace)

**Backend work**
- Auth module (register, verify-otp, resend, login, refresh, forgot/reset, google)
- Users module (`/me`, public profile)
- bcrypt hashing; JWT guards; auth event logging (SEC-10)
- NodeMailer integration
- Temp OTP store (Redis or collection — decision required)
- Account lockout/rate limit (resolve 15 vs 30 min conflict first)

**Frontend work**
- Landing, Register, OTP, Login, Forgot/Reset screens (SDD Screens 1–4)
- Redux auth slice; token storage/refresh handling
- Google sign-in entry points

**Database work**
- User collection + indexes (`email` unique, `googleId`)
- OTP temp persistence
- Refresh token hash storage fields (SEC-2)

**External services**
- NodeMailer SMTP
- Google OAuth credentials

**Testing requirements**
- Registration happy path + invalid password/email/OTP
- Login success/failure/lockout
- Refresh rotation
- Google account exists / not registered paths
- Password reset flow
- Protected route rejects missing/invalid JWT

**Expected result**
- Users can create accounts, verify email, log in, reset password, and access protected API/UI shell

---

### Milestone M2 — Friends & Social Graph

**Objective**  
Enable UC-6 / FR-SG-1..4 relationship graph (chat prerequisite).

**Features**
- Send / cancel / accept / reject friend requests
- Friends list
- Follow / unfollow
- Followers / following lists
- Real-time friend-request notification hook (completes fully with M3)

**Backend work**
- FriendRequest module + state transitions (PENDING/ACCEPTED/REJECTED/EXPIRED)
- Follow edges service
- Guard: no self-friend, no duplicates, no existing friends
- Messaging-enabled flag/check helper for chat later

**Frontend work**
- Profile page actions (Add Friend, Cancel, Accept/Decline, Follow, Message entry)
- Requests list UI

**Database work**
- FriendRequest collection
- User graph fields (friends/followers/following — confirm schema decision)
- Optional TTL/job for 30-day request expiry (FR-SG-2)

**External services**
- None new (Socket notify optional stub)

**Testing requirements**
- Request lifecycle state tests
- Duplicate/self/already-friends errors
- Accept enables friendship check API used by chat
- Follow/unfollow feed membership implications (unit/service level)

**Expected result**
- Users can connect and follow; friendship predicate available for chat/feed

---

### Milestone M3 — Notification System

**Objective**  
FR-NF-1 and FR-NF-3 baseline (generation + realtime delivery + offline badge).

**Features**
- Persist notifications for like/dislike, comment, friend request, message (and follow if decided)
- Notification panel; mark read / read-all
- Socket push when recipient online; badge when offline

**Backend work**
- Notification module + creation helpers for other modules
- Socket gateway notification emit
- List/read APIs

**Frontend work**
- Notification panel (Screen 11)
- Redux notifications slice + badge
- Socket subscription

**Database work**
- Notification collection + compound index

**External services**
- Socket.io (in-process gateway)

**Testing requirements**
- Notification created on friend accept/request
- Online user receives socket event
- Offline user sees stored notifications on next fetch
- Mark read updates badge

**Expected result**
- Central notification inbox with realtime delivery path

---

### Milestone M4 — Posts, Comments, Reactions, Reels (Pre-Moderation Hook Points)

**Objective**  
UC-3 content features and FR-PC-*; FR-NF-2 feed shell. Wire moderation ports but may use pass-through mock until M5 if needed—**final acceptance requires M5 gating**.

**Features**
- Create/list feed posts with media
- Soft-delete own posts
- Like/dislike exclusive reaction
- Comments chronological
- Upload reels
- Relative/absolute timestamps
- Report action entry (completed with M5)

**Backend work**
- Post/Comment/Reel modules
- Media upload to cloud storage
- Feed query using follow/friend graph
- Socket events for new post / reaction counts
- Notification producers for like/comment

**Frontend work**
- Home feed, create post modal, reel presentation (Screens 5–6)
- Comment/like/dislike/report UI

**Database work**
- Post, Comment, Reel collections + indexes
- Soft-delete field; retention policy later

**External services**
- Cloud media storage
- CDN optional

**Testing requirements**
- Empty post rejected
- Media type/size validation (after resolving doc conflicts)
- Like/dislike exclusivity
- Delete authorization (own only)
- Feed returns followed users’ content

**Expected result**
- Users can publish and interact with content in a unified feed (moderation enforcement finalized in M5)

---

### Milestone M5 — AI Moderation Pipeline

**Objective**  
UC-8 / FR-AM-1..4 automated safety gate; replace any pass-through from M4.

**Features**
- Moderate posts, comments, images, reels before publish
- Unsafe → block + user message + queue log
- Low confidence → NEEDS_REVIEW hold
- API unavailable → pending hold (**confirm against REL-4 conflict before coding**)
- User report → queue + optional AI re-scan (FR-PC-3)
- Moderation feedback UI (Screen 12)

**Backend work**
- AIModerationService wrapper
- ModerationQueue collection writes
- Integrate into create post/comment/reel (and prepare for stories)
- Pending publish worker/retry strategy

**Frontend work**
- Flagged / under-review toasts and edit-resubmit path
- Report dialog reasons

**Database work**
- ModerationQueue indexes
- Content status fields if adopted

**External services**
- AI Moderation API (provider decision required)

**Testing requirements**
- Mock SAFE / UNSAFE / LOW_CONFIDENCE / TIMEOUT
- Ensure unsafe never appears in public feed
- Report creates queue item
- User notification on rejection/pending

**Expected result**
- No user content is publicly visible without documented moderation path

---

### Milestone M6 — Stories System

**Objective**  
UC-4 / FR-ST-1..4 ephemeral stories.

**Features**
- Upload image/video story (AI moderated)
- Stories bar + fullscreen viewer
- Viewer list for owner
- 24h TTL expiry

**Backend work**
- Story module + TTL index
- View recording (unique viewer)
- Socket `new story` to followers
- Reuse moderation service

**Frontend work**
- Stories bar, uploader, viewer (Screen 7)

**Database work**
- Story collection; TTL on `expiresAt`; `authorId` index

**External services**
- Cloud storage; AI moderation

**Testing requirements**
- Validation limits (after resolving UC vs FR size/count conflicts)
- Viewer list authorization
- TTL expiry behavior (Atlas TTL timing tolerance)
- Unsafe story blocked

**Expected result**
- Ephemeral stories work end-to-end with expiry and viewer tracking

---

### Milestone M7 — Real-Time Chat

**Objective**  
UC-5 / FR-RC-1..5 friends-only messaging.

**Features**
- Conversation list + history
- Real-time text messages
- Image sharing in chat
- Online/offline presence
- Typing indicators
- sent/delivered/seen statuses
- Reconnect/sync
- Message notifications

**Backend work**
- Conversation/Message modules
- Chat gateway events
- Friendship guard on send
- Presence registry
- Image upload path (≤10MB)

**Frontend work**
- Chat UI (Screen 8)
- Redux chat slice + socket middleware/handlers

**Database work**
- Conversation + Message collections + indexes

**External services**
- Socket.io; cloud storage for images
- Redis adapter optional for multi-instance (SCA-4)

**Testing requirements**
- Non-friend cannot message
- Delivery status transitions
- Offline store-and-forward
- Typing show/hide
- Presence updates
- Reconnect delivers pending

**Expected result**
- Two friends can chat in realtime with presence/typing/history

---

### Milestone M8 — Marketplace & Ads

**Objective**  
UC-7 / FR-MP-1..4 external ads browsing.

**Features**
- Category browse
- Interest/location filtering
- Keyword search
- Trending categories
- Ad detail + external link out
- Cache fallback when API down

**Backend work**
- Marketplace module + external client
- MarketplaceCache TTL 1h
- Rate-limit awareness
- No payment endpoints

**Frontend work**
- Marketplace page (Screen 10): categories, search, trending, detail CTA to external site

**Database work**
- MarketplaceCache collection + TTL + category index

**External services**
- OLX / eBay / RapidAPI (provider decision required)

**Testing requirements**
- Cache hit/miss
- Upstream failure returns cache or graceful error
- Filters/search params
- Ensure no payment flow exists

**Expected result**
- Authenticated users can browse external ads inside FriendsBook safely/degraded-gracefully

---

### Milestone M9 — Integration Hardening & NFR Pass

**Objective**  
Cross-module polish against usability/performance/security/reliability checklists.

**Features**
- End-to-end flows across all modules
- Error logging consistency
- Security review of uploads, CORS, rate limits
- Accessibility pass against SDD principles
- Resolve any remaining “pending moderation” UX
- Load smoke test for sockets (~100 connections target)

**Backend work**
- Hardening middleware; audit logs; backup verification with Atlas
- Optional Redis cache/adapter if decided in scope for demo

**Frontend work**
- Responsive QA; USE-5 guided walkthrough fixes
- Empty/error states consistency

**Database work**
- Index review; TTL verification; backup/restore drill

**External services**
- All prior services in staging configuration

**Testing requirements**
- Full regression across UC-1..UC-8
- Security negative tests (SEC-*)
- Performance smoke (PER-* best effort)
- Checklist sign-off in `requirements-checklist.md`

**Expected result**
- Demo-ready integrated system with known residual risks documented

---

### Milestone M10 — Deployment & Evaluation Demo

**Objective**  
Deploy per SRS operating environment hosting constraints.

**Features**
- Production/staging deploy of frontend + backend
- HTTPS
- Env-based secrets
- Seed/demo accounts for evaluation (non-secret)
- Monitoring/log access for viva/demo

**Backend work**
- Deploy NestJS + Socket.io to chosen host
- Production MongoDB Atlas
- SMTP/OAuth/AI/Marketplace keys in host secrets

**Frontend work**
- Deploy SPA to chosen host; API/socket URL config

**Database work**
- Production collection indexes/TTL ensured

**External services**
- Vercel / Render / Netlify (split decision required)
- All third-party prod credentials

**Testing requirements**
- Smoke test production URLs for auth, feed, chat, marketplace
- CORS/HTTPS verification
- Socket connectivity on deployed origin

**Expected result**
- Publicly accessible FriendsBook demo matching documented web scope

---

## 7. Suggested Sprint Packaging (Scrum)

| Sprint package | Milestones |
|----------------|------------|
| Sprint 1 | M0 + M1 |
| Sprint 2 | M2 + M3 |
| Sprint 3 | M4 + M5 |
| Sprint 4 | M6 + M7 |
| Sprint 5 | M8 + M9 |
| Sprint 6 | M10 + buffer/fixes |

Adjust sprint length to team calendar; keep dependency order.

---

## 8. Architecture Compliance Summary (vs SDD)

Roadmap preserves:
- Layered NestJS backend + React SPA
- REST + Socket.io dual channel
- Domain modules from SDD
- Data entities from SDD §8 (with documented gaps)
- Algorithms for register/OTP, createPost+AI, chat send, story TTL
- Exclusion of Admin Dashboard

---

## 9. SRS Compliance Summary

Roadmap includes milestones for every in-scope FR family (AU, NF, PC, ST, SG, RC, MP, AM) and NFR hardening/deploy.  
Items blocked by inconsistencies are flagged in §10 and in `requirements-checklist.md` — not silently chosen.

---

## 10. Documentation Inconsistencies / Ambiguities (Unresolved)

These must be decided by the team before the related milestone implementation:

1. **Password-reset OTP expiry:** UC-2 = 10 minutes; FR-AU-5 = 1 hour.
2. **Login lockout duration:** UC-2 = 15 minutes; SEC-4 = 30 minutes (also IP rate limit vs account lock wording).
3. **Typing indicator hide delay:** requirement text 3s vs business rule 2s (FR-RC-3); UC-5 says 3s.
4. **Chat image formats:** UC-5 allows GIF; FR-RC-4 lists JPG/PNG only.
5. **Story media limits:** UC-4 allows up to 50MB; FR-ST-1/SDD PDL use 5MB image / 10MB video / 15s video.
6. **Multiple stories:** UC-4 allows multiple concurrent stories; FR-ST-1 says one active story per user.
7. **Post media limits:** FR-PC-1 detailed limits vs UC-3 “50MB per upload” / MOV support differences.
8. **AI failure behavior:** UC-8/FR require hold-without-publish; REL-4 says do not block publish and use keyword filtering.
9. **AI time budget:** PER-3 ≤3s vs FR-AM-1 ≤10s.
10. **Story expiry tolerance:** PER-4 within +5 minutes vs REL-6 within +1 hour.
11. **Post-OTP UX:** UC-1 redirects to login; SDD `verifyOTP()` returns JWTs (auto-session).
12. **Human review without Admin Dashboard:** `NEEDS_REVIEW` / report queue has no in-scope reviewer tool.
13. **Blocked users:** FR-SG mentions blocks; no full Block use case/FR module; UI shows Block.
14. **UI extras without clear FRs:** voice messages, check-in, feeling/activity, share button.
15. **Notification types:** SDD enum vs follow/dislike/accept events in narratives.
16. **Comment & User graph schema incompleteness** in SDD data dictionary.
17. **Post.status** used in PDL but absent from Post dictionary.
18. **Marketplace provider:** OLX vs eBay vs RapidAPI primary choice unclear.
19. **AI vendor** unspecified.
20. **Hosting split** among Vercel/Render/Netlify unspecified.
21. **Redis/Cloud storage** required for MVP vs later (mentioned in SDD/NFR, not SRS §2.2 core list).
22. **FR-AM-4 dependencies** list FR-PC-7 & FR-ST-1 (likely should reference reel requirement FR-PC-6).
23. **Guest actor** listed on authenticated use cases (likely template copy-paste).
24. **Proposal PDF** could not be fully text-extracted in this pass; SRS cites proposal sections — re-verify against PDF manually if proposal-only requirements exist beyond SRS.

---

## 11. Recommended First Build

**Build first: Milestone M0, then M1 (Authentication & User Management).**

Rationale:
- Unblocks every protected module
- Exercises MongoDB, NestJS modules, React/Redux, NodeMailer, JWT, Google OAuth
- Matches SDD sequence diagrams starting with registration OTP
- Minimizes rework compared to building feed/chat first

Immediately after M1, prioritize **M2 Friends/Follow** because chat and meaningful social feed both depend on it.
)
