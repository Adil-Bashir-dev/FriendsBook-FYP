# FriendsBook — Frontend Developer Guide

Practical guide for maintaining `frontend/`.

---

## 1. Folder structure

```text
frontend/
  package.json
  vite.config.js
  index.html
  .env.example
  src/
    main.jsx
    App.jsx
    index.css
    app/store.js
    pages/
    components/
      layout/AppShell.jsx
      auth/
      landing/
      stories/
      notifications/
    features/
      auth/
      friends/
      notifications/
      feed/
      stories/
      chat/
      marketplace/
      app/
    services/
      api.js
      socket.js
    constants/
    utils/
```

---

## 2. React architecture

- **Vite** bundles the SPA.
- **React Router** defines routes in `App.jsx`.
- **Redux Toolkit** holds client state; async work via `createAsyncThunk`.
- **Tailwind v4** via `@import 'tailwindcss'` in `index.css` and `@tailwindcss/vite` plugin.
- Authenticated chrome: wrap page content in `AppShell`.

---

## 3. Pages (routes)

| Route | Page | Notes |
|-------|------|-------|
| `/` | HomePage | Landing |
| `/register` `/login` `/verify-otp` `/forgot-password` `/reset-password` | Auth flows | Use `AuthLayout` |
| `/auth/google/callback` | GoogleCallbackPage | Reads tokens from query |
| `/privacy` `/terms` | Static legal-ish pages | Short copy |
| `/app` | AppHomePage | Feed + stories |
| `/friends` | FriendsPage | Social graph UI |
| `/messages` | ChatPage | Chat UI |
| `/marketplace` | MarketplacePage | Ads UI |
| `/users/:id` | UserProfilePage | Profile + actions |

Unknown paths redirect to `/`.

---

## 4. Components

| Area | Responsibility |
|------|----------------|
| `AppShell` | Nav links, logout, socket connect/handlers |
| `AuthLayout` / `Alert` | Auth screens |
| `landing/*` | Marketing page sections only |
| `StoriesBar` / `StoryViewer` | Stories UI |
| `NotificationsBell` | Notification panel |

---

## 5. Redux store

Configured in `src/app/store.js`:

`app`, `auth`, `friends`, `notifications`, `feed`, `stories`, `chat`, `marketplace`

### Auth state (critical)

- `accessToken`, `refreshToken`, `user` persisted to `localStorage` keys:
  - `fb_access_token`
  - `fb_refresh_token`
  - `fb_user`
- Hydrated on slice init.

### Calling APIs from thunks

Pattern:

```js
export const loadX = createAsyncThunk('domain/loadX', async (_, { getState, rejectWithValue }) => {
  try {
    return await someApi.method(getState().auth.accessToken);
  } catch (e) {
    return rejectWithValue(e.message);
  }
});
```

---

## 6. API communication

File: `src/services/api.js`

- Base URL: `import.meta.env.VITE_API_URL || 'http://localhost:3000/api'`
- Helper `request()` sets JSON headers and optional `Authorization: Bearer …`
- Multipart endpoints use raw `fetch` + `FormData` (posts, reels, stories, chat media)

Namespaces: `authApi`, `friendsApi`, `notificationsApi`, `feedApi`, `storiesApi`, `chatApi`, `marketplaceApi`

**Implemented but unused in UI:** `authApi.refresh`, `feedApi.getModerationStatus`

---

## 7. Routing and auth guards

There is **no** central protected-route wrapper. Each authenticated page:

```js
useEffect(() => {
  if (!accessToken) navigate('/login');
}, [accessToken, navigate]);
if (!accessToken) return null;
```

---

## 8. Socket.io client

File: `src/services/socket.js`

- `connectAppSocket(accessToken, handlers)` — single shared socket
- Auth: `auth: { token: accessToken }`
- Wired in `AppShell` to dispatch Redux actions
- Chat send uses `socket.timeout(8000).emit('chat:send', payload, (err, response) => …)`

URL resolution: `VITE_SOCKET_URL` → else API origin without `/api` → `http://localhost:3000`

---

## 9. Tailwind CSS

- Utility classes in JSX
- Landing-specific CSS variables/animations in `components/landing/landing.css`
- Global body background in `index.css`

---

## 10. Environment variables

See `frontend/.env.example`:

- `VITE_API_URL`
- `VITE_SOCKET_URL`

Create `frontend/.env` to override. Restart Vite after changes.

---

## 11. How to add a page

1. Create `src/pages/MyPage.jsx`.
2. Add `<Route path="/my-page" element={<MyPage />} />` in `App.jsx`.
3. If authenticated, wrap with `AppShell` and redirect when logged out.
4. Add nav link in `AppShell` if needed.

---

## 12. How to add a component

1. Place under `src/components/<area>/`.
2. Keep presentational components free of API calls when possible; pass data/handlers as props or use Redux.

---

## 13. How to add Redux state

1. Create `src/features/myfeature/myfeatureSlice.js`.
2. Export reducer; register in `store.js`.
3. Add thunks that call `api.js`.
4. Use `useSelector` / `useDispatch` in pages.

---

## 14. How to call a backend API

1. Add method to the right namespace in `api.js`.
2. Call it from a thunk or (rarely) directly in a page.
3. Handle errors via `rejectWithValue` and UI `Alert`.

---

## 15. How to modify existing UI

- Authenticated app look: mostly Tailwind in page + `AppShell`.
- Landing: only edit `components/landing/*` and `HomePage.jsx`.
- Avoid changing Redux shapes without updating all consumers.

---

## 16. Run / build

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173
npm run build        # output: frontend/dist
npm run preview      # preview production build
npm run lint         # oxlint
```

There are **no** frontend unit/e2e test suites in the repo.

---

## 17. Important files

| File | Responsibility | Careful? |
|------|----------------|----------|
| `App.jsx` | All routes | Yes — easy to break navigation |
| `store.js` | Reducers registration | Yes |
| `services/api.js` | All REST paths | Yes — must match backend |
| `services/socket.js` | Realtime connection | Yes |
| `features/auth/authSlice.js` | Session persistence | Yes |
| `components/layout/AppShell.jsx` | Socket + nav | Yes |
