# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

FriendsBook is a social network (Final Year Project): a NestJS 11 + Mongoose API with Socket.io in `backend/`, and a React 19 + Vite + Redux Toolkit + Tailwind 4 SPA (plain JSX, no TypeScript) in `frontend/`. They are separate npm packages with no root `package.json`, so run commands from inside each.

## Commands

Backend (`cd backend`):

```bash
npm run start:dev                                   # API on :3000, all routes under /api (check: GET /api/health)
npm run build
npm test                                            # unit tests (src/**/*.spec.ts); models are mocked, no DB needed
npx jest src/modules/chat/chat.service.spec.ts      # one file
npx jest -t "part of the test name"                 # one test
npm run test:e2e                                    # boots the full AppModule; needs a working .env
node scripts/m4-content-smoke.mjs                   # m1..m8 smoke scripts; see below
npx eslint "src/modules/chat/**/*.ts"               # lint without changing files
```

Frontend (`cd frontend`): `npm run dev` (port 5173), `npm run build`, `npm run lint` (oxlint). It has no tests.

- `npm run lint` in the backend runs with `--fix` over everything. There are hundreds of existing violations, so it rewrites many unrelated files. Lint only the files you touched.
- Passing Jest tests don't mean the types are right: `isolatedModules` makes ts-jest skip type checking. `npm run build` type-checks the source but excludes specs; `npx tsc --noEmit` includes them and currently reports errors in several spec files.
- Smoke scripts need the API running and `MONGODB_URI` set. They register users and read OTPs straight from that database, so they write test data to whichever cluster `.env` names. Override targets with `SMOKE_API_URL` / `SMOKE_SOCKET_URL`.

## Environment

Copy `backend/.env.example` to `backend/.env`. `JWT_ACCESS_SECRET` is mandatory (startup throws without it), and real use needs `MONGODB_URI`. SMTP, Google OAuth and SafePay (`SAFEPAY_*`) are only needed for those flows. Settings are read through `src/config/configuration.ts`.

## Which docs to trust

The root README (says only M0/M1 exist) and `docs/planning/` are out of date. `docs/final-documentation/` is closer but predates recent work: for example, it says the marketplace is browse-only and the soft-delete purge isn't automated, and both are now wrong. The code wins.

Comments such as `D5=C`, `FR-PC-2`, `UC-7` or `M4` refer to design decisions, SRS requirements, use cases and milestones.

## Backend architecture

**Auth.** There is no global guard; each controller opts in with `@UseGuards(JwtAuthGuard)`. The guard also answers 403 `ONBOARDING_REQUIRED` until the user has chosen their interests, except on routes marked `@AllowBeforeOnboarding()`; sockets are refused too. `req.user` is `{ userId, email, role }`. The global `ValidationPipe` uses `forbidNonWhitelisted`, so a field missing from a DTO causes a 400.

**Realtime.** There is one Socket.io server. `NotificationsGateway` owns it: it authenticates the JWT handshake, tracks presence, and joins each socket to a `user:<id>` room. Other services inject it and call `emitToUsers(userIds, event, payload)`. `ChatGateway` shares the same server and only adds the incoming `chat:*` and `call:*` handlers; those return `{ ok, error }` acks rather than throwing. Presence, calls (`CallService`) and marketplace rate limits live in process memory, so the API assumes a single instance.

Adding a server event takes three edits: emit it in the backend, register it in `frontend/src/services/socket.js`, and dispatch it in `AppShell.jsx`.

**Social graph.** `FriendsService` decides who may see or do what: `areFriends` gates calls, `getContentAudienceIds` picks who gets feed events, and `getFriendIds` drives presence and story access. Changes there affect most features. Friends, Users and Notifications depend on each other in a cycle, hence the `forwardRef()` calls.

**Profile privacy.** `user.profileVisibility` is the only privacy setting and covers the profile and everything posted on it. Every read of someone's profile, posts, reels or media must go through `FriendsService` (`assertCanViewProfile`, `getViewableProfileIds`, `presentUsers`, `filterViewers`): public means any signed-in user, private means owner, friends and followers. Accounts older than the setting have no value and count as private, so use `isPublicProfile()` rather than comparing the field. Following is instant, so a private profile can only be followed by friends. Stories stay friends-only regardless.

**Home feed.** `RecommendationService` serves `GET /feed`: stage 1 is content in the viewer's `feedInterests`, stage 2 everything else, then `exhausted: true`. The cursor carries the stage, start time and interests of the run, which keeps the two stages from overlapping; access is rechecked on every page. `feedInterests` is separate from `interests`, which personalises the marketplace.

**Categorization.** `CategorizationService` gives each published post and reel one topic through an OpenAI-compatible chat API (`AI_CATEGORY_*`, falling back to `OPENAI_API_KEY`), in the background and separately from moderation. The queue is the documents' own `categoryStatus` and `categoryNextAttemptAt`. Uncategorized content is never recommended to strangers, only shown to the author's friends and followers in stage 2. Category ids live in `interest.constants.ts` and are repeated in `frontend/src/constants/interests.js`.

**Moderation.** Posts, comments, reels, stories, and chat text and images go through `ModerationService.evaluateForPublish()` first (chat video/audio and marketplace listings do not). It returns `PUBLISH`, `REJECT` or `HOLD_PENDING`; callers must handle all three. Low confidence counts as a reject, and a provider timeout or outage gives `HOLD_PENDING`. Video is rejected unless the provider is `mock` or `AI_MODERATION_VIDEO_ENABLED=true`.

**Providers.** Moderation and marketplace each choose a mock or external provider through a DI token and env var. Mock is the default, and choosing external can silently fall back to mock: moderation when its URL or key is missing, marketplace always, since its external provider is a stub.

**Media.** `MediaService` stores uploads on local disk and saves absolute URLs built from `MEDIA_PUBLIC_BASE_URL`. Files under `/uploads` are public, with two exceptions enforced by middleware in `main.ts`: story media (`StoryMediaAccess`, author and friends) and the posts and reels of private profiles (`ProfileMediaAccess`). Both take the token from the Authorization header or `?access_token=` (`utils/mediaSrc.js` adds it in the frontend). `main.ts` always serves `<cwd>/uploads`, so setting `MEDIA_UPLOAD_DIR` elsewhere breaks media URLs. Size, duration and MIME limits are in `common/constants/content.constants.ts`.

**Deletion.** Posts, reels and comments are soft-deleted with `isDeleted`, so queries must filter on it. `ContentPurgeService` permanently deletes them after 30 days, running at startup and then daily.

**Marketplace.** There are two sources: `MarketplaceService` (cached provider ads) and `ListingsService` (users' own listings, cart, orders, reviews). The controller merges them with `ListingsService.combine()`. Orders are cash on delivery or SafePay (older orders with `txnRefNo` were JazzCash, which has been removed). Stock is reserved with atomic `findOneAndUpdate` calls, and `stockHeld` on the order records whether it currently holds stock, so it isn't released twice. Keep that pattern rather than read-then-save. Every SafePay outcome (return, cancel, retry, webhook) goes through `ListingsService.settleSafepay()`, which asks SafePay's server for the tracker state rather than trusting callback parameters; only its atomic `pending → paid` update notifies the seller. The webhook needs `rawBody: true` in `main.ts` for its HMAC-SHA512 signature check.

**Chat.** Conversations are one-to-one and unique by `pairKey` (the two sorted user ids). Any registered user can message any other, despite the docs and names like `searchFriends`; only calls need friendship. The exception is reconnect sync (`syncSince`), which returns friends' conversations only. Don't put a unique index on the `participants` array; it would limit each user to one conversation.

## Frontend architecture

- `services/api.js` holds every REST call as per-domain objects (`authApi`, `chatApi`, ...). Thunks pass in `getState().auth.accessToken`. JSON calls use `request()`; multipart uploads call `fetch` directly and repeat the error handling.
- Sessions are kept in `localStorage` (`fb_access_token`, `fb_refresh_token`, `fb_user`). There is no general refresh on 401: access tokens last 15 minutes by default, and only calls wrapped in `withFreshToken` (marketplace account panels, feed, onboarding, visibility) refresh.
- The only route guard is `RequireOnboarding` in `App.jsx`, which sends accounts without interests to `/onboarding`. Each private page redirects to `/login` itself and wraps its content in `AppShell`, which also owns the socket connection, every socket-to-Redux dispatch, the call overlay and logout cleanup.
- WebRTC call state is in `features/calls/callSession.js`, a module-level store with `subscribeCall`, not Redux.
- Theming: `index.css` defines `--fb-*` variables per `data-theme` and globally overrides stock Tailwind colour classes (`.bg-white`, `.text-slate-700`, ...) to use them. A colour class without an override there won't adapt to dark mode.
