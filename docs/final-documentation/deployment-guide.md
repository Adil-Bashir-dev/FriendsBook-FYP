# FriendsBook — Deployment Guide

Based on **actual** build scripts and env usage.  
**No** Docker/Vercel/Render config files exist in the repository — deploy steps are manual/host-generic.

---

## 1. Recommended topology

```text
[ Users ]
    │
    ├─ HTTPS Frontend static host (Vite dist/)
    │
    └─ HTTPS Backend Node process (Nest dist/main)
            ├─ MongoDB Atlas
            ├─ SMTP provider (OTP email)
            ├─ Google OAuth (optional)
            └─ Persistent disk or object storage for /uploads  (currently local disk)
```

Socket.io must reach the **same origin/host** as the Nest API (or a proxy that supports WebSockets).

---

## 2. Frontend

### Build

```bash
cd frontend
npm ci
# set production env before build (Vite inlines VITE_* at build time)
npm run build
```

Output: `frontend/dist/`

### Required env (build-time)

| Variable | Example |
|----------|---------|
| `VITE_API_URL` | `https://api.yourdomain.com/api` |
| `VITE_SOCKET_URL` | `https://api.yourdomain.com` |

### Host

Any static host (Netlify, Vercel, S3+CDN, Nginx). Configure SPA fallback to `index.html`.

---

## 3. Backend

### Build & start

```bash
cd backend
npm ci
npm run build
npm run start:prod
# equivalent: node dist/main
```

### Required env (runtime)

Minimum:

- `MONGODB_URI`
- `JWT_ACCESS_SECRET` (long random)
- `JWT_REFRESH_SECRET` (long random, different)
- `PORT` (platform-provided or `3000`)
- `FRONTEND_URL` (exact frontend origin for Google redirect)
- `MEDIA_PUBLIC_BASE_URL` (public URL where `/uploads` is reachable)

Strongly recommended:

- SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`
- Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`

Optional:

- `AI_MODERATION_PROVIDER=mock` (keep mock unless you implement external)
- `MARKETPLACE_PROVIDER=mock`

Full list: `environment-variables.md`.

### CORS

`main.ts` currently uses `origin: true` (reflect request origin). For production, consider restricting to your frontend origin (code change required — not documented as already done).

### Uploads

Files are written under `backend/uploads` (process cwd). On ephemeral hosts (many PaaS free tiers), files **disappear** on restart unless you attach persistent storage or change media strategy.

---

## 4. MongoDB Atlas

1. Create cluster + database user.
2. Network Access: allow your backend host IPs (or carefully use `0.0.0.0/0` for demos only).
3. Copy SRV connection string into `MONGODB_URI`.
4. Ensure indexes are created by Mongoose on boot (TTL indexes for OTP, stories, marketplace cache).

---

## 5. External services checklist

| Service | Configure where | Production notes |
|---------|-----------------|------------------|
| SMTP | Backend env | Use real transactional email; verify sender domain |
| Google OAuth | Google Cloud Console + backend env | Authorized JS origins = frontend; redirect URI = `GOOGLE_CALLBACK_URL` |
| AI moderation | Backend env | Keep `mock` unless external provider is implemented |
| Marketplace | Backend env | Keep `mock` unless vendor client is implemented |
| Socket.io | Same as API URL | Proxy must support WebSocket upgrade |

---

## 6. Smoke verification after deploy

From a machine that can reach the API:

```bash
cd backend
set SMOKE_API_URL=https://api.yourdomain.com/api
set SMOKE_SOCKET_URL=https://api.yourdomain.com
node scripts/m1-auth-smoke.mjs
# … optionally m2–m8
```

Also manually: register → OTP email → login → feed → chat between two friends → marketplace page.

---

## 7. Secrets

- Never commit `.env`
- Rotate JWT secrets if leaked
- Do not put `AI_MODERATION_API_KEY` or SMTP passwords in frontend env
