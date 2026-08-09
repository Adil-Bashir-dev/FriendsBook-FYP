# FriendsBook — Architecture Plan

**Source of truth:** FYP Proposal, SRS v1.0, SDD v1.0  
**Status:** Planning only (no application code)  
**Date:** 2026-08-09

---

## 1. Purpose

This document translates the Software Design Description (SDD) into an implementation-oriented architecture plan that stays aligned with:

- Client-Server architecture with layered NestJS backend (SDD §4)
- Dual communication channels: REST + Socket.io (SRS §2.1, SDD §4.1)
- Documented technology stack (SRS §2.2)
- Explicit exclusions (Admin Dashboard removed from scope)

---

## 2. Architecture Style (Aligned with SDD)

### 2.1 High-level style

FriendsBook uses a **Client-Server** architecture with a **layered Application Tier**:

| Tier | Technology | Responsibility |
|------|------------|----------------|
| Presentation Tier (Client) | React.js, Tailwind CSS, Redux Toolkit | SPA UI, local/global state, REST calls, Socket.io client |
| Application Tier (Server) | Node.js + NestJS | Controllers, services, Socket.io gateway, external integrations |
| Data Tier | MongoDB Atlas + Mongoose | Persistent documents, TTL indexes, indexes for feed/chat/notifications |

### 2.2 Backend layers (SDD §4.2)

1. **Presentation Layer** — NestJS controllers; DTO validation; JWT guards
2. **Business Logic Layer** — NestJS services; orchestration; AI moderation calls; Socket.io emits; marketplace caching
3. **Data Access Layer** — Mongoose schemas/models; queries only here
4. **Gateway Layer (Real-Time)** — Socket.io gateway for chat, typing, presence, notifications

### 2.3 Communication pattern

```
React SPA ──REST (CRUD / auth / feeds / marketplace)──► NestJS Controllers
React SPA ──Socket.io (chat / presence / typing / live notifications / feed events)──► NestJS Gateway
NestJS ──Mongoose──► MongoDB Atlas
NestJS ──HTTPS──► NodeMailer SMTP, Google OAuth, AI Moderation API, Marketplace API, Cloud media storage
```

---

## 3. Technology Stack (Documented)

### Frontend
- React.js
- Tailwind CSS
- Redux Toolkit
- Socket.io-client

### Backend
- Node.js
- NestJS
- Socket.io (NestJS Gateway)
- JWT authentication
- NodeMailer (OTP / email)
- Google OAuth
- Mongoose ODM

### Database
- MongoDB Atlas

### Real-time
- Socket.io

### Deployment / hosting (SRS §2.2)
- Vercel
- Render
- Netlify

> **Ambiguity:** Documentation lists Vercel, Render, and Netlify without assigning which hosts frontend vs backend. Decision required before Milestone 0/final deploy (see inconsistencies report).

### Supporting tech mentioned in design/NFR (not in §2.2 stack list)
- Redis (OTP temp store option in SDD §9.1; Socket.io clustering SCA-4; caching SCA-5)
- Cloud storage for media uploads (SDD algorithms §9.3–9.5)
- CDN for static assets (SCA-3)

> These appear in SDD/NFR and must be decided explicitly; they are not silently assumed as equal to the core stack in SRS §2.2.

---

## 4. Major System Modules

Aligned with SDD introduction and SRS functional sections:

| Module ID | Module | Primary SRS refs | Primary SDD design artifacts |
|-----------|--------|------------------|------------------------------|
| M1 | Authentication & User Management | FR-AU-1..5, UC-1, UC-2 | Auth controller/service, User model, OTP flow |
| M2 | Notification System | FR-NF-1..3 | Notification model, Socket delivery |
| M3 | Posts, Comments & Reactions (+ Reels) | FR-PC-1..7, UC-3 | Post/Comment/Reel models, createPost PDL |
| M4 | Stories System | FR-ST-1..4, UC-4 | Story model + TTL, uploadStory PDL |
| M5 | Friends & Social Graph | FR-SG-1..4, UC-6 | FriendRequest model, follow/unfollow |
| M6 | Real-Time Chat | FR-RC-1..5, UC-5 | Conversation/Message, ChatGateway, sendMessage PDL |
| M7 | Marketplace & Ads | FR-MP-1..4, UC-7 | MarketplaceCache, external API client |
| M8 | AI Moderation | FR-AM-1..4, UC-8 | ModerationQueue, AIModerationService |

**Explicitly excluded from architecture:** Admin Dashboard (committee action in SRS/SDD revision history).

---

## 5. Proposed Project Folder Structure

Monorepo recommended for FYP cohesion; each app remains independently runnable.

```text
FriendsBook/
├── docs/
│   ├── Friends Book FYP Proposal.pdf
│   ├── FYP SRS.docx
│   ├── FYP SDD.docx
│   └── planning/
│       ├── implementation-roadmap.md
│       ├── architecture-plan.md
│       ├── database-plan.md
│       ├── api-plan.md
│       └── requirements-checklist.md
│
├── frontend/                          # React SPA
│   ├── public/
│   ├── src/
│   │   ├── app/                       # routes, providers, store setup
│   │   ├── components/                # reusable UI (by domain)
│   │   │   ├── auth/
│   │   │   ├── feed/
│   │   │   ├── stories/
│   │   │   ├── chat/
│   │   │   ├── friends/
│   │   │   ├── marketplace/
│   │   │   ├── notifications/
│   │   │   └── common/
│   │   ├── features/                  # Redux slices + feature hooks
│   │   │   ├── auth/
│   │   │   ├── feed/
│   │   │   ├── stories/
│   │   │   ├── chat/
│   │   │   ├── friends/
│   │   │   ├── marketplace/
│   │   │   ├── notifications/
│   │   │   └── moderation/
│   │   ├── pages/                     # Landing, Login, Register, Feed, Chat, Marketplace, Profile
│   │   ├── services/                  # REST clients, Socket.io client
│   │   ├── hooks/
│   │   ├── utils/
│   │   ├── styles/
│   │   └── main.jsx / App.jsx
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.js / CRA config (TBD by team, React remains)
│
├── backend/                           # NestJS API + Socket.io
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── common/                    # guards, filters, interceptors, DTOs helpers
│   │   ├── config/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── posts/
│   │   │   ├── comments/
│   │   │   ├── reels/
│   │   │   ├── stories/
│   │   │   ├── friends/
│   │   │   ├── chat/                  # includes gateway
│   │   │   ├── notifications/
│   │   │   ├── marketplace/
│   │   │   └── moderation/
│   │   └── shared/                    # mail, storage, ai-client wrappers
│   ├── test/
│   ├── package.json
│   └── nest-cli.json
│
├── shared/                            # optional shared contracts (types/constants)
│   ├── types/
│   └── constants/
│
└── README.md                          # project overview (later; not created in this planning step)
```

### Module layout convention (backend)

Each NestJS domain module should follow SDD layering:

```text
modules/<domain>/
  <domain>.module.ts
  <domain>.controller.ts      # Presentation
  <domain>.service.ts         # Business logic
  <domain>.schema.ts          # Data access (Mongoose)
  dto/
  (optional) <domain>.gateway.ts  # for real-time domains
```

---

## 6. Frontend Architecture Notes

### 6.1 State (Redux Toolkit)
Global state suggested by SDD §4.1:
- Auth tokens / session user
- Feed data
- Chat state
- Notifications

Feature-local UI state may remain in components when not shared.

### 6.2 Screens mapped from SDD §11.2
1. Landing (unauthenticated)
2. Registration
3. OTP Verification
4. Login
5. Home Feed
6. Create Post
7. Story Viewer
8. Chat Interface
9. Friend Profile / Friend Request
10. Marketplace
11. Notification Panel
12. AI Moderation feedback UI

### 6.3 Interface principles (SDD §11.1)
- Unified feed
- Real-time feedback
- Responsive Tailwind breakpoints
- Accessibility target: WCAG 2.1 AA (stated in SDD)

---

## 7. Backend Architecture Notes

### Controllers (one per domain — SDD §4.2.1)
Auth, User, Post, Story, Chat, Notification, Marketplace, Moderation  
(+ Comments/Reels may be nested under Post module or separate modules; both are consistent with OOP modularity if ownership is clear)

### Cross-cutting concerns
- JWT auth guards on protected routes (SEC-3)
- DTO validation / sanitization (SEC-6)
- Rate limiting for auth (SEC-4)
- CORS restrictions (SEC-8)
- Auth event logging (SEC-10)
- Error logging (REL-5)

### Real-time gateway events (from use cases / NFRs)
- Chat: send/receive message, delivered/seen, typing start/stop, reconnect sync
- Presence: online/offline
- Notifications: push when online
- Social/content: new post / new story signals to followers (UC-3, UC-4)

---

## 8. External Services

| Service | Purpose | Docs reference |
|---------|---------|----------------|
| NodeMailer + SMTP provider | Registration OTP, password reset OTP, welcome email | UC-1, UC-2, FR-AU-3, FR-AU-5 |
| Google OAuth 2.0 | Register/login | FR-AU-2 |
| AI Moderation API | Text/image/video safety | UC-8, FR-AM-* |
| Marketplace API (OLX / eBay / RapidAPI) | Browse/search ads | UC-7, FR-MP-* |
| Cloud media storage | Images/videos/reels/stories/chat images | SDD algorithms |
| Hosting: Vercel / Render / Netlify | Deploy SPA and/or API | SRS §2.2 |
| MongoDB Atlas | Primary DB | CO-1 |
| Redis (if adopted) | OTP temp store / cache / Socket.io adapter | SDD §9.1, SCA-4/5 |

---

## 9. Security Architecture (from SRS §5.3)

- bcrypt password hashing (cost ≥ 10) — SEC-1
- JWT access (15m) + refresh (7d), refresh stored hashed — SEC-2 / UC-2 business rules
- JWT required on non-auth endpoints — SEC-3
- Login rate limit / lockout — SEC-4 (**conflict with UC-2 lock duration**; see inconsistencies)
- HTTPS/TLS 1.2+ — SEC-5
- Input validation against NoSQL injection, XSS, CSRF — SEC-6
- Upload validation (type/size; malware scan stated) — SEC-7
- CORS allowlist — SEC-8
- Minimal data collection — SEC-9
- Auth audit logs — SEC-10

**Role model:** User role only (`role: user`). Admin role/dashboard removed from scope (SDD User dictionary).

---

## 10. Scalability Notes (SRS §5.5)

Documented targets (may be partially future-facing for FYP demo):
- Horizontal scaling behind load balancer — SCA-1
- MongoDB sharding above 10k users — SCA-2
- CDN for static/media — SCA-3
- Socket.io Redis adapter clustering — SCA-4
- Redis caching for profiles/posts/feed — SCA-5

Implementation roadmap should prioritize **demo-scale correctness** first, then add Redis/CDN when foundation modules are stable—without dropping documented NFR intent.

---

## 11. Architecture Compliance Check vs SDD

| SDD expectation | Planning stance | Status |
|-----------------|-----------------|--------|
| Client-Server + layered backend | Adopted | Compliant |
| React + Tailwind + Redux Toolkit client | Adopted | Compliant |
| NestJS modules/controllers/services/schemas | Adopted | Compliant |
| REST + Socket.io dual channel | Adopted | Compliant |
| MongoDB Atlas + Mongoose | Adopted | Compliant |
| Domain modules listed in SDD intro | Adopted (M1–M8) | Compliant |
| No Admin Dashboard in design | Excluded | Compliant |
| OOP / Scrum incremental delivery | Roadmap uses milestones/sprints | Compliant |
| Data entities in §8.3 | Database plan mirrors dictionary + noted gaps | Mostly compliant; gaps reported |
| Cloud storage + Redis mentioned in algorithms/NFR | Flagged as decision items | Needs team decision |

---

## 12. Explicit Non-Goals (Architecture)

Do **not** design or implement:
- Native mobile apps (CO-7 — future work)
- Admin dashboard / admin review UI (committee exclusion)
- In-platform payments/transactions (UC-7 BR-4)
- Hosting proprietary marketplace listings (UC-7 BR-1)
- Advanced enterprise recommendation engines / highly sophisticated AI moderation (CO-8)

---

## 13. Open Architecture Decisions (Do Not Resolve Here)

1. Exact hosting split among Vercel / Render / Netlify
2. Concrete AI Moderation API provider
3. Concrete Marketplace API provider (OLX vs eBay vs RapidAPI)
4. Concrete cloud media storage provider
5. Whether Redis is mandatory for MVP OTP/cache/Socket clustering or deferred
6. How “human review / NEEDS_REVIEW” is resolved without Admin Dashboard
)
