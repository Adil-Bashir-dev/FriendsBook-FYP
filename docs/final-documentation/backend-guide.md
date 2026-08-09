# FriendsBook — Backend Developer Guide

Practical guide for maintaining `backend/` without Cursor.

---

## 1. Folder structure

```text
backend/
  package.json
  .env                 # local secrets (gitignored)
  .env.example         # template
  scripts/             # m1–m8 smoke tests (node .mjs)
  src/
    main.ts
    app.module.ts
    config/configuration.ts
    database/
    common/constants/
    modules/
      auth/
      users/
      friends/
      notifications/
      media/
      moderation/
      posts/
      reels/
      stories/
      chat/
      marketplace/
      mail/
      health/
  test/                # e2e jest config + sample e2e
  uploads/             # created at runtime for media
```

Typical module layout:

```text
modules/<name>/
  <name>.module.ts
  <name>.controller.ts   # optional
  <name>.service.ts
  <name>.gateway.ts      # chat / notifications
  schemas/*.schema.ts
  dto/*.dto.ts
  *.spec.ts
  providers/             # moderation / marketplace
```

---

## 2. NestJS modules (purpose)

| Module | Purpose | Important files |
|--------|---------|-----------------|
| Auth | Register, OTP, login, refresh, Google, reset | `auth.service.ts`, `auth.controller.ts`, `jwt.strategy.ts`, `google.strategy.ts` |
| Users | Profile read/search; follow endpoints host | `users.service.ts`, `users.controller.ts`, `user.schema.ts` |
| Friends | Friend requests + friendship checks | `friends.service.ts`, `friends.controller.ts` |
| Notifications | Persist + emit notifications | `notifications.service.ts`, `notifications.gateway.ts` |
| Media | Save multipart buffers to disk | `media.service.ts` |
| Moderation | AI gate + report rescan | `moderation.service.ts`, providers |
| Posts / Feed | Posts, comments, reactions, feed | `posts.service.ts`, `posts.controller.ts`, `feed.controller.ts` |
| Reels | Short videos | `reels.service.ts` |
| Stories | 24h stories | `stories.service.ts` |
| Chat | Conversations + messages + chat gateway | `chat.service.ts`, `chat.gateway.ts` |
| Marketplace | Ads browse/cache | `marketplace.service.ts` |
| Mail | Nodemailer wrapper | `mail.service.ts` |
| Health | Liveness | `health.controller.ts` |

---

## 3. Controllers, services, DTOs, guards

- **Controllers:** HTTP only; use `@UseGuards(JwtAuthGuard)` for protected routes; read `req.user.userId` from JWT strategy.
- **Services:** Business logic; inject models with `@InjectModel` and other services.
- **DTOs:** `class-validator` decorators; enabled globally in `main.ts` (`whitelist`, `forbidNonWhitelisted`, `transform`).
- **Guards:** `JwtAuthGuard` (`modules/auth/guards/jwt-auth.guard.ts`), `GoogleAuthGuard` for OAuth routes.
- **Middleware:** No custom Express middleware module beyond Nest pipes/CORS/static assets.

---

## 4. Authentication (backend)

See `authentication-guide.md`. Entry points live in `AuthController` under `/api/auth/*`.

JWT strategy validates access token and exposes `{ userId, email, role }`.

---

## 5. Database integration

- Connection: `database/database.module.ts` + `MONGODB_URI`.
- Models: Mongoose schemas per module.
- Prefer service methods over ad-hoc queries in controllers.

---

## 6. Validation and errors

- DTO validation → Nest `BadRequestException` automatically on invalid body.
- Services throw `BadRequestException`, `UnauthorizedException`, `ForbiddenException`, `NotFoundException`, `ConflictException`, `HttpException` (e.g. 429 marketplace rate limit).
- Moderation rejections often return structured messages including a `moderation` object (consumed by frontend).

---

## 7. API structure

- Global prefix: `/api`
- Static media: `/uploads/<filename>`
- Controllers use resource nouns: `auth`, `users`, `friends`, `posts`, `feed`, `reels`, `stories`, `conversations`, `notifications`, `moderation`, `marketplace`, `health`

Full endpoint list: `api-reference.md`.

---

## 8. Socket.io gateway

- Connection auth + presence: `NotificationsGateway`
- Chat events: `ChatGateway`
- Fanout helper: `notificationsGateway.emitToUsers(userIds, event, payload)`

Details: `realtime-chat-guide.md`.

---

## 9. Environment variables

Copy `backend/.env.example` → `backend/.env`. Full list: `environment-variables.md`.

Minimum to boot API meaningfully:

- `MONGODB_URI`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`

---

## 10. How to add a new backend module

1. Create `src/modules/myfeature/` with module, service, optional controller, schema.
2. Register schema: `MongooseModule.forFeature([{ name, schema }])`.
3. Import `MyFeatureModule` in `app.module.ts`.
4. Export service if other modules need it.
5. Add unit tests under `*.spec.ts`.
6. Restart `npm run start:dev`.

---

## 11. How to add a new endpoint

1. Add method on the relevant controller with decorator `@Get`/`@Post`/…
2. Add DTO if body validation needed.
3. Implement logic in the service.
4. Protect with `@UseGuards(JwtAuthGuard)` when authenticated.
5. Update frontend `api.js` if the SPA should call it.
6. Manually test with browser/Postman or extend a smoke script.

---

## 12. How to modify an existing endpoint

1. Find controller method → follow into service.
2. Adjust DTO/schema carefully (migration risk on Atlas data).
3. Update unit tests and any smoke script assumptions.
4. Check frontend callers in `frontend/src/services/api.js` and slices.

---

## 13. How to add/change a database model

1. Edit or create `schemas/*.schema.ts`.
2. Register in the module’s `MongooseModule.forFeature`.
3. Update service create/query/update paths.
4. Add indexes in schema if query patterns need them.
5. Remember: changing field names does not auto-migrate old documents.

---

## 14. Run / build / test

```bash
cd backend
npm install
copy .env.example .env   # then fill values (Windows)
npm run start:dev        # watch mode
npm run build
npm run start:prod       # node dist/main after build
npm test                 # jest unit tests
npm run test:e2e         # e2e config (may need living server/DB depending on test)
```

Smoke example (server must be running):

```bash
cd backend
node scripts/m1-auth-smoke.mjs
```

Optional env for smoke: `SMOKE_API_URL`, `SMOKE_SOCKET_URL`.

---

## 15. Module deep-dives (important methods)

### AuthService
Register, verify OTP, login (lockout), refresh, logout, forgot/reset password, Google profile upsert.

### FriendsService
`sendRequest`, accept/reject/cancel, `areFriends`, `getFriendIds`, follow helpers, `getContentAudienceIds` for fanout.

### PostsService / ReelsService / StoriesService
Create paths call moderation; publish only when allowed; soft-delete; feed composition.

### ModerationService
`evaluateForPublish`, `rescanReportedPost`, `getStatusForUser`.

### ChatService
`getOrCreateConversation`, `sendMessage`, `acknowledgeSeen`, pagination, image upload helper.

### MarketplaceService
`browseAds`, `searchAds`, `getTrending`, `getAdDetail`, cache + rate limiter.

### NotificationsGateway
`handleConnection` / disconnect, `isUserOnline`, `emitToUsers`, presence to friends.

---

## 16. Dependencies between modules

- Chat → Friends (friends-only), Notifications gateway, Media, Users
- Posts/Stories/Reels → Moderation, Media, Friends (audience), Notifications
- Friends → Notifications (request/accept events)
- Marketplace → Users (location/interests)
- Notifications gateway → Friends (`getFriendIds` for presence) via `forwardRef`
