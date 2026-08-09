# FriendsBook — System Architecture

This document describes the **actual** architecture in the repository.

---

## 1. Overall architecture

FriendsBook is a **monorepo-style** project with two independently runnable apps:

| App | Path | Role |
|-----|------|------|
| Frontend SPA | `frontend/` | React UI, Redux state, Socket.io client |
| Backend API | `backend/` | NestJS REST + Socket.io + Mongoose |

There is **no** API gateway, **no** Redis, and **no** separate realtime microservice in the current code.

---

## 2. Frontend architecture

```text
frontend/src/
  main.jsx          → React root + Redux Provider
  App.jsx           → React Router routes
  app/store.js      → configureStore
  pages/            → route-level screens
  components/       → reusable UI (layout, auth, landing, stories, notifications)
  features/*/       → Redux slices + thunks
  services/api.js   → fetch wrappers to Nest /api
  services/socket.js→ Socket.io client singleton
```

### Patterns in use

- **Pages** own screen composition and auth redirects (`if (!accessToken) navigate('/login')`).
- **AppShell** wraps authenticated pages: nav + socket wiring.
- **Redux Toolkit** holds domain state; thunks call `api.js` or emit socket events.
- **No shared `<ProtectedRoute>` component** — each authenticated page guards itself.

---

## 3. Backend architecture

```text
backend/src/
  main.ts                 → Nest bootstrap, CORS, ValidationPipe, static uploads
  app.module.ts           → module composition
  config/configuration.ts → typed env mapping
  database/               → Mongoose root connection
  common/constants/       → shared limits and tokens
  modules/*/              → domain modules (controller/service/schema/…)
```

### NestJS module map (`app.module.ts`)

`ConfigModule` → `DatabaseModule` → `MailModule` → `UsersModule` → `AuthModule` → `NotificationsModule` → `FriendsModule` → `MediaModule` → `ModerationModule` → `ReelsModule` → `PostsModule` → `StoriesModule` → `ChatModule` → `MarketplaceModule` → `HealthModule`

### Layered responsibilities

| Layer | Responsibility |
|-------|----------------|
| Controllers | HTTP routes, JWT guards, multipart upload wiring |
| Gateways | Socket.io handlers (`NotificationsGateway`, `ChatGateway`) |
| Services | Business rules, DB, moderation, mail, fanout |
| Schemas | Mongoose models |
| DTOs | class-validator request shapes (auth, search, comments, etc.) |
| Providers | Pluggable AI / marketplace implementations via DI tokens |

---

## 4. Request / response flow (REST)

1. Browser calls `VITE_API_URL` (e.g. `http://localhost:3000/api/...`).
2. Nest `ValidationPipe` (whitelist + forbid non-whitelisted) validates DTOs where used.
3. `JwtAuthGuard` (when applied) validates Bearer access token via Passport JWT strategy.
4. Controller delegates to service.
5. Service uses Mongoose models / other services.
6. JSON response returned (or multipart upload handled via Multer memory storage then `MediaService`).

Global prefix: **`/api`**. Static files: **`/uploads/`** (no `/api` prefix).

---

## 5. Authentication flow (high level)

```text
Register → OTP email → verify OTP → Login → accessToken + refreshToken
Google → /api/auth/google → callback → redirect frontend with tokens in query
Protected REST → Authorization: Bearer <accessToken>
Refresh → POST /api/auth/refresh { refreshToken } → new pair (backend rotates)
```

Frontend stores tokens in `localStorage` but **does not currently auto-refresh** on 401. See `authentication-guide.md`.

---

## 6. Database interaction

- `DatabaseModule` connects with `MONGODB_URI` via `@nestjs/mongoose`.
- Each feature module registers schemas with `MongooseModule.forFeature`.
- Soft delete for posts/comments/reels uses `isDeleted` flags (hidden from feeds).
- Stories and marketplace cache use MongoDB **TTL indexes** on `expiresAt`.

---

## 7. Socket.io communication

- Same HTTP server as Nest (`@nestjs/platform-socket.io`).
- `NotificationsGateway` authenticates connection, tracks online users, joins `user:{userId}` rooms, emits presence to friends, and provides `emitToUsers` / `emitNotificationNew`.
- `ChatGateway` handles chat subscribe messages after connection is authenticated.
- Producers (posts, stories, reactions, notifications, chat) call gateway helpers.

**Documented but not implemented:** Redis Socket.io adapter for multi-instance scale.

---

## 8. External API communication

| Integration | How |
|-------------|-----|
| SMTP | Nodemailer in `MailService` |
| Google OAuth | Passport Google strategy |
| AI moderation | DI token `AI_MODERATION_PROVIDER` → mock or external stub |
| Marketplace | DI token `MARKETPLACE_PROVIDER` → mock or external stub |

---

## 9. AI moderation flow

Content create paths (posts, comments, images-as-part-of-post, stories; reels blocked for video) call `ModerationService.evaluateForPublish` before public persistence / publish.

Outcomes: publish, reject, or hold pending. Reports on posts trigger `rescanReportedPost`. Details: `ai-moderation-guide.md`.

---

## 10. Marketplace flow

Authenticated REST → `MarketplaceService` → cache (`MarketplaceCache`) → provider (`mock` catalog by default) → personalization using user location/interests (and demo defaults) → JSON to frontend Marketplace page. Details: `marketplace-guide.md`.

---

## 11. Deployment architecture

**No Dockerfile, vercel.json, render.yaml, or CI workflow exists in the project root for FriendsBook.**

Intended manual deploy shape (from how the apps are built):

```text
Static/hosting SPA (frontend dist/)  →  points VITE_API_URL / VITE_SOCKET_URL at API
Node host (backend dist/ + node dist/main) → MongoDB Atlas + optional SMTP/OAuth
Local or attached disk for uploads/   →  MEDIA_PUBLIC_BASE_URL must be public URL
```

See `deployment-guide.md`.

---

## 12. Important folders

| Path | Responsibility |
|------|----------------|
| `backend/src/modules/*` | Domain logic — preferred place for feature changes |
| `backend/src/common/constants` | Shared limits (auth, content, marketplace, moderation) |
| `backend/scripts/` | Milestone smoke scripts (not wired into npm scripts) |
| `frontend/src/features/*` | Redux domain state |
| `frontend/src/pages/*` | Screens / routes |
| `frontend/src/components/landing/*` | Public marketing page only |
| `docs/planning/` | Pre-implementation planning (may differ from code) |
| `docs/final-documentation/` | This package — current implementation |
| `docs/*.docx` / Proposal PDF | Formal FYP documents — do not treat as runtime truth alone |
