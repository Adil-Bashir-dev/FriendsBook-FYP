# FriendsBook — Project Overview

**Document type:** Final technical documentation (implementation-accurate)  
**Source of truth:** Current repository code and Git history (M0–M8 + landing redesign)  
**Last reviewed against code:** 2026-08-09

---

## 1. Project name

**FriendsBook**

Tagline (product UI): **Connect. Share. Belong.**

---

## 2. Project purpose

FriendsBook is a **web-only social networking application** that combines:

- Account registration and login
- Friends and follow relationships
- Posts, comments, reactions, and short reels
- Temporary stories
- Real-time chat between friends
- Notifications
- AI-assisted content moderation before publish
- Marketplace **browsing** of external-style ads (demo/mock provider)

It was developed as a Final Year Project (FYP). Academic language is kept out of the public product UI; this documentation package is for maintainers and examiners.

---

## 3. Problem being solved

Typical social features are split across many apps (posts, chat, stories, marketplace). FriendsBook unifies a practical subset into one authenticated web app, with automated moderation for user-generated content and a browse-only marketplace surface.

---

## 4. Main features (implemented)

| Area | Status |
|------|--------|
| Email registration + OTP verification | Implemented |
| Login with JWT (access + refresh) | Implemented |
| Password reset via OTP | Implemented |
| Google OAuth login/register | Implemented (needs Google credentials) |
| Account lockout after failed logins | Implemented |
| Friend requests (send/accept/reject/cancel) | Implemented |
| Follow / unfollow | Implemented |
| Notifications (persist + realtime) | Implemented |
| Posts, comments, like/dislike, report | Implemented |
| Reels (upload/list/like/view) | Implemented (video publish blocked by moderation policy) |
| Stories (image, 24h TTL, viewers) | Implemented |
| 1:1 friends-only chat + presence + typing + seen | Implemented |
| AI moderation gate (mock provider default) | Implemented |
| Marketplace ads browse/search/trending (mock) | Implemented |
| Marketing landing page | Implemented |
| Privacy / Terms static pages | Implemented (short product copy) |
| Admin Dashboard | **Not implemented** (explicitly out of scope) |
| First-party marketplace listings / payments | **Not implemented** |
| Cloud media storage (S3 etc.) | **Not implemented** — local `/uploads` |
| Silent frontend access-token refresh | **Not implemented** (refresh API exists; UI does not auto-call it) |
| Production hosting configs (Docker/Vercel/Render) | **Not present in repo** |

---

## 5. Technology stack (actual)

| Layer | Technology |
|-------|------------|
| Frontend | React 19, Vite 8, Redux Toolkit, React Router 7, Tailwind CSS v4, Lucide React, Socket.io-client |
| Backend | NestJS 11, Mongoose 9, Passport JWT + Google OAuth, Socket.io (Nest websockets), Nodemailer, bcrypt, class-validator |
| Database | MongoDB Atlas (connection via `MONGODB_URI`) |
| Realtime | Socket.io on the same Nest HTTP server (no Redis adapter in code) |
| Media | Local disk `uploads/` served at `/uploads/` |

---

## 6. High-level architecture

```text
Browser (React SPA)
   ├── REST  →  NestJS /api/*
   └── Socket.io  →  same Nest process
NestJS
   ├── Controllers / Gateways
   ├── Services
   ├── Mongoose models → MongoDB Atlas
   ├── Local filesystem (uploads)
   ├── SMTP (optional)
   ├── Google OAuth (optional)
   ├── AI moderation provider (mock | external stub)
   └── Marketplace provider (mock | external stub)
```

---

## 7. Current implementation status (Git milestones)

| Commit theme | Milestone |
|--------------|-----------|
| `Implement M0 project foundation` | M0 |
| `Implement M1 authentication` | M1 |
| `Implement M2 friends and follow` | M2 |
| `Implement M3 notifications` | M3 |
| `Implement M4 posts comments reactions and reels` | M4 |
| `Implement M5 AI moderation` | M5 |
| `Implement M6 stories` | M6 |
| `Implement M7 chat and real-time messaging` | M7 |
| `Implement M8 marketplace` | M8 |
| `Redesign FriendsBook landing page` | UI polish |

Planning docs under `docs/planning/` describe intended design. Prefer **this package** for “what the code does today.”

---

## 8. Major modules

**Backend (`backend/src/modules/`):** auth, users, friends, notifications, media, moderation, posts, reels, stories, chat, marketplace, mail, health  

**Frontend (`frontend/src/`):** pages, features (Redux slices), components (layout, auth, landing, stories, notifications), services (`api.js`, `socket.js`)

---

## 9. External services

| Service | Required for demo? | Notes |
|---------|-------------------|-------|
| MongoDB Atlas | **Yes** | Core persistence |
| SMTP (NodeMailer) | Recommended | OTP/welcome emails; without SMTP, mail may fail depending on config |
| Google OAuth | Optional | Needs client ID/secret + callback URLs |
| Real AI moderation API | Optional | Default is **mock**; external HTTP adapter is a stub |
| Real marketplace vendor API | Optional | Default is **mock**; external provider throws unavailable |

---

## 10. Database

MongoDB via Mongoose. Collections correspond to schemas for User, Otp, FriendRequest, Follow, Post, Comment, Report, Reel, Story, Conversation, Message, Notification, ModerationQueue, MarketplaceCache. See `database-guide.md`.

---

## 11. Frontend

SPA at Vite port **5173** by default. Authenticated shell: Feed, Friends, Messages, Marketplace, notifications bell. Public: landing, auth pages, privacy/terms.

---

## 12. Backend

NestJS listens on **PORT** (default **3000**), global prefix `/api`, CORS `origin: true`, static `/uploads`.

---

## 13. Real-time communication

Socket.io shares the Nest HTTP server. Connection authenticated with JWT. Used for notifications, feed/story fanout, reactions, chat, presence, typing.

---

## 14. Authentication

JWT access (default 15m) + refresh (default 7d, hashed in DB). OTP for registration and password reset. Google OAuth redirect flow. Frontend stores tokens in `localStorage`.

---

## 15. Documented vs implemented (summary)

| Item | SRS/planning | Code |
|------|--------------|------|
| Admin Dashboard | Excluded | Not built |
| Cloud storage | Often mentioned in SDD | **Local uploads only** |
| Marketplace payments | Excluded | Not built |
| External marketplace APIs (OLX/eBay) | Planned | **Mock catalog**; external stub only |
| AI moderation | Required | **Mock default**; external stub returns unavailable |
| Chat friends-only | Required | Implemented |
| Redis for sockets | Optional NFR | **Not implemented** |
