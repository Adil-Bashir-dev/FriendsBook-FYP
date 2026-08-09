# FriendsBook — Codebase Map

A practical map for returning to the project months later.

---

## Repository root

```text
FriendsBook/
  backend/                 NestJS API + Socket.io
  frontend/                React SPA
  docs/
    planning/              Pre-build planning (may diverge from code)
    final-documentation/   THIS package — current implementation
    FYP SRS.docx / SDD.docx / Proposal.pdf
  README.md                (if present — may be minimal)
```

---

## Backend critical files

| Path | What it does | Depends on it | Casual edit? |
|------|--------------|---------------|--------------|
| `backend/src/main.ts` | Boot, CORS, ValidationPipe, static `/uploads` | Entire API | Careful |
| `backend/src/app.module.ts` | Module wiring | Nest DI graph | Careful when adding modules |
| `backend/src/config/configuration.ts` | Env → config object | All services reading ConfigService | Careful |
| `backend/.env.example` | Documented env template | Humans / deploys | Update when adding env vars |
| `backend/src/database/database.module.ts` | Mongo connection | All schemas | Careful |
| `backend/src/modules/auth/**` | Auth lifecycle | Every protected feature | High risk |
| `backend/src/modules/users/**` | User model + search/follow routes | Social + marketplace personalization | Medium |
| `backend/src/modules/friends/**` | Graph + friendship checks | Chat gate, presence, feed audience | High risk |
| `backend/src/modules/notifications/**` | Notify persist + **main Socket gateway** | Realtime fanout across app | High risk |
| `backend/src/modules/media/**` | Local upload storage | Posts/stories/chat images | Medium |
| `backend/src/modules/moderation/**` | Publish gate | Posts/comments/stories/reels | High risk |
| `backend/src/modules/posts/**` | Posts/comments/reactions/reports/feed | Feed UI | Medium |
| `backend/src/modules/reels/**` | Reels | Feed/reels UI | Medium |
| `backend/src/modules/stories/**` | Stories TTL | Stories UI | Medium |
| `backend/src/modules/chat/**` | Chat REST + ChatGateway | Messages UI | High risk |
| `backend/src/modules/marketplace/**` | Ads browse | Marketplace UI | Medium |
| `backend/src/common/constants/**` | Limits & DI tokens | Many modules | Careful — global impact |
| `backend/scripts/m*-*.mjs` | Milestone smokes | Manual QA | Safe to extend |

---

## Frontend critical files

| Path | What it does | Depends on it | Casual edit? |
|------|--------------|---------------|--------------|
| `frontend/src/main.jsx` | React root + Redux Provider | App boot | Rarely |
| `frontend/src/App.jsx` | All routes | Navigation | Careful |
| `frontend/src/app/store.js` | Reducer registration | All slices | Careful |
| `frontend/src/services/api.js` | REST client | Almost all features | High risk — keep in sync with backend |
| `frontend/src/services/socket.js` | Socket singleton | AppShell / chat | High risk |
| `frontend/src/features/auth/authSlice.js` | Session + localStorage | Entire SPA auth | High risk |
| `frontend/src/components/layout/AppShell.jsx` | Nav + socket wiring | Authenticated pages | High risk |
| `frontend/src/pages/*` | Screens | Routes | Feature-local usually OK |
| `frontend/src/components/landing/*` | Marketing landing only | `/` | Safe for UI polish |
| `frontend/src/features/*/…Slice.js` | Domain state | Matching pages | Medium |
| `frontend/index.html` | Title/fonts | Landing look | Low risk |
| `frontend/.env.example` | Vite env docs | Deploy/build | Update with new VITE_ vars |

---

## Docs you should not casually rewrite

| Path | Why |
|------|-----|
| `docs/FYP SRS.docx` | Formal requirements submission |
| `docs/FYP SDD.docx` | Formal design submission |
| `docs/Friends Book FYP Proposal.pdf` | Proposal artifact |
| `docs/planning/*` | Historical planning — useful, but not runtime truth |

Prefer updating **`docs/final-documentation/`** when the **code** changes.

---

## Data & runtime artifacts (not source)

| Path | Notes |
|------|-------|
| `backend/.env` | Secrets — gitignored |
| `backend/uploads/` | User media — local disk |
| `backend/dist/` | Build output |
| `frontend/dist/` | Build output |
| `**/node_modules/` | Dependencies |

---

## Mental model (where to start)

```text
Change UI copy/layout on landing → frontend/components/landing
Change authenticated screen → frontend/pages + features slice
Change API contract → backend controller/service THEN frontend api.js
Change friendship rules → friends.service (impacts chat!)
Change what can be published → moderation.service
Change realtime event → notifications.gateway / chat.gateway + socket.js handlers
```

---

## Git milestone map (main)

| Commit subject | Milestone |
|----------------|-----------|
| Implement M0 project foundation | M0 |
| Implement M1 authentication | M1 |
| Implement M2 friends and follow | M2 |
| Implement M3 notifications | M3 |
| Implement M4 posts comments reactions and reels | M4 |
| Implement M5 AI moderation | M5 |
| Implement M6 stories | M6 |
| Implement M7 chat and real-time messaging | M7 |
| Implement M8 marketplace | M8 |
| Redesign FriendsBook landing page | Landing UI |

Use `git log --oneline` for the authoritative list on your machine.
