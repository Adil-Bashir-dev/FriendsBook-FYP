# FriendsBook — Development Guide (Manual / VS Code)

For continuing development **without Cursor**, using VS Code or similar.

---

## 1. Prerequisites

- Node.js **20+** recommended (LTS)
- npm
- Git
- MongoDB Atlas account (or local MongoDB)
- Optional: SMTP credentials, Google OAuth credentials
- VS Code + extensions: ESLint (optional), Prettier (optional)

---

## 2. Clone and install

```bash
git clone <your-repo-url> FriendsBook
cd FriendsBook

cd backend
npm install
copy .env.example .env
# edit .env — set MONGODB_URI, JWT secrets at minimum

cd ../frontend
npm install
copy .env.example .env
# usually defaults are fine for local
```

---

## 3. Environment setup

### Backend `.env`

See `backend/.env.example` and `environment-variables.md`.

Generate secrets (PowerShell example):

```powershell
[Convert]::ToHexString((1..64 | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]]).ToLower()
```

### Frontend `.env`

```env
VITE_API_URL=http://localhost:3000/api
VITE_SOCKET_URL=http://localhost:3000
```

---

## 4. Run locally (two terminals)

**Terminal A — backend**

```bash
cd backend
npm run start:dev
# http://localhost:3000/api/health
```

**Terminal B — frontend**

```bash
cd frontend
npm run dev
# http://localhost:5173
```

---

## 5. Development workflow

1. Create a Git branch for each feature.
2. Decide whether change is backend, frontend, or both.
3. Find the module using `codebase-map.md`.
4. Make small changes; run the related unit tests / smoke script.
5. Commit with a clear message.
6. Push and open PR if you use PRs.

---

## 6. How to find the correct module

| I want to change… | Look here |
|-------------------|-----------|
| Login/register | `backend/src/modules/auth`, `frontend/src/features/auth`, auth pages |
| Friends | `modules/friends`, `features/friends`, `FriendsPage.jsx` |
| Feed/posts | `modules/posts`, `features/feed`, `AppHomePage.jsx` |
| Stories | `modules/stories`, `features/stories` |
| Chat | `modules/chat`, `features/chat`, `ChatPage.jsx`, gateways |
| Notifications | `modules/notifications`, `features/notifications` |
| Moderation rules | `modules/moderation` |
| Marketplace | `modules/marketplace`, `features/marketplace` |
| Landing UI only | `frontend/src/components/landing`, `HomePage.jsx` |
| Env defaults | `backend/src/config/configuration.ts`, `.env.example` |

---

## 7. How to add a feature (example: “user bio edit”)

1. **Backend:** add `PATCH /users/me` in `users.controller.ts` + service update + DTO.
2. **Test:** unit test or manual Postman call with JWT.
3. **Frontend:** add `usersApi.updateMe` in `api.js`, thunk in a slice, form on profile page.
4. **Smoke:** login → update → `GET /users/me` shows new bio.
5. Commit.

---

## 8. How to modify an existing feature

1. Locate controller/service or Redux thunk.
2. Trace data from UI → API → DB.
3. Update both sides if contract changes.
4. Run `npm test` in backend for touched specs.
5. Manually verify related screens.

---

## 9. Debugging

| Symptom | Where to look |
|---------|----------------|
| API 401 | Token missing/expired; Network tab Authorization header |
| API 400 | ValidationPipe / DTO; response `message` array |
| OTP not arriving | SMTP env; backend logs; check `otps` collection in Atlas |
| Socket not connecting | `VITE_SOCKET_URL`, JWT on handshake, backend console |
| Upload fails | MIME/size constants; `uploads` folder permissions |
| Blank authenticated page | `accessToken` null → redirected; check localStorage |

Backend logs appear in the Nest terminal. Frontend errors appear in browser DevTools console.

---

## 10. Tests and builds

```bash
# Backend unit tests
cd backend && npm test

# Backend build
cd backend && npm run build

# Frontend build
cd frontend && npm run build

# Smoke (example)
cd backend
# ensure server running on 3000
node scripts/m4-content-smoke.mjs
```

---

## 11. Git workflow (safe habits)

```bash
git status
git checkout -b feature/short-name
# … edit …
git add <files>
git commit -m "Describe why the change exists"
git push -u origin feature/short-name
```

### Checkpoint before risky work

```bash
git add -A
git commit -m "Checkpoint before <experiment>"
# or
git branch backup/before-experiment
```

### Recover

```bash
git restore <file>           # discard unstaged file changes
git reset --soft HEAD~1      # undo last commit, keep changes staged (careful)
git switch main
git switch -c recover/<name>
```

Never force-push `main` unless you fully understand the impact.

---

## 12. Project map for newcomers

Read in this order:

1. `project-overview.md`
2. `codebase-map.md`
3. `development-guide.md` (this file)
4. Domain guide for your task (auth/chat/moderation/…)
