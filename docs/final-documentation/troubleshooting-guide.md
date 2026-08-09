# FriendsBook — Troubleshooting Guide

Problems relevant to the **current** Nest + Vite + Atlas + Socket.io stack.

---

## Backend does not start

| | |
|--|--|
| **Symptom** | Nest exits immediately / crash on boot |
| **Likely causes** | Missing `MONGODB_URI`; invalid URI; port in use; TypeScript build error in watch mode |
| **Diagnose** | Read terminal stack trace; verify `.env` exists in `backend/`; test URI in Atlas |
| **Fix** | Set `MONGODB_URI`; free `PORT`; run `npm run build` to see compile errors |

---

## Port already in use (3000 / 5173)

| | |
|--|--|
| **Symptom** | `EADDRINUSE` |
| **Diagnose** | `netstat -ano | findstr :3000` (Windows) |
| **Fix** | Kill the old Node process, or set `PORT=3001` and point frontend `VITE_API_URL` accordingly |

---

## MongoDB connection failure

| | |
|--|--|
| **Symptom** | Mongoose connection error / timeout |
| **Causes** | Wrong password; IP not allowlisted; DNS/SRV issues; empty URI |
| **Fix** | Atlas Network Access; reset DB user password; use full SRV string; ensure internet access |

---

## Environment variable missing

| | |
|--|--|
| **Symptom** | JWT verify fails; OTP mail fails; Google OAuth broken |
| **Diagnose** | Compare `.env` to `.env.example`; restart Nest after edits |
| **Fix** | Fill required secrets; never rely on empty Google placeholders |

---

## JWT errors / sudden logout

| | |
|--|--|
| **Symptom** | 401 on `/api/*`; UI kicks to login |
| **Causes** | Access token expired (15m default); secret changed; malformed Bearer header |
| **Diagnose** | Decode JWT expiry; check localStorage `fb_access_token` |
| **Fix** | Log in again; note frontend **does not auto-refresh** yet — call `/auth/refresh` manually or implement UI refresh |

---

## OTP problems

| | |
|--|--|
| **Symptom** | “Invalid OTP” or email never arrives |
| **Causes** | SMTP not configured; OTP expired (10 min); wrong purpose; reading wrong email |
| **Diagnose** | Check Atlas `otps` collection for `code`; check Nest mail errors |
| **Fix** | Configure SMTP; use resend-otp; for local demos you may read OTP from DB if mail is disabled |

---

## Email / SMTP problems

| | |
|--|--|
| **Symptom** | Register succeeds in API but no inbox message |
| **Fix** | Set `SMTP_HOST/USER/PASS`; use an app password; check spam; confirm `MAIL_FROM` allowed by provider |

---

## Google OAuth problems

| | |
|--|--|
| **Symptom** | Redirect error / `invalid_client` |
| **Causes** | Wrong client ID/secret; callback URL mismatch; `FRONTEND_URL` wrong |
| **Fix** | Align Google Console redirect with `GOOGLE_CALLBACK_URL`; frontend callback route `/auth/google/callback` must exist |

---

## CORS problems

| | |
|--|--|
| **Symptom** | Browser blocks API calls |
| **Note** | Backend currently `origin: true` — usually permissive. If you tighten CORS later, allow the Vite origin and credentials. |
| **Diagnose** | Browser console CORS error text |

---

## Socket.io connection problems

| | |
|--|--|
| **Symptom** | Chat/notifications not realtime |
| **Causes** | Wrong `VITE_SOCKET_URL`; token missing; proxy strips WebSockets; user offline map |
| **Diagnose** | Network tab WS connection; server disconnect logs |
| **Fix** | Point socket URL to API origin (no `/api`); ensure logged in; allow WS on reverse proxy |

---

## Frontend API errors

| | |
|--|--|
| **Symptom** | Red error alerts; failed fetch |
| **Diagnose** | DevTools Network → response JSON `message` |
| **Fix** | Match `VITE_API_URL` including `/api`; ensure backend running; fix 4xx validation fields |

---

## Build errors (backend TypeScript)

| | |
|--|--|
| **Symptom** | `nest build` fails (e.g. TS1272 import type) |
| **Fix** | Use `import type` for type-only imports used with decorators; fix reported file/line |

---

## Build errors (frontend Vite)

| | |
|--|--|
| **Symptom** | `vite build` fails on unresolved import |
| **Fix** | Check path casing; ensure dependency installed (`lucide-react`, etc.) |

---

## npm errors

| | |
|--|--|
| **Symptom** | `ENOENT` / peer dependency warnings |
| **Fix** | Delete `node_modules` + lockfile only if necessary, then `npm install` in the correct app folder (`frontend` vs `backend`) |

---

## Git errors

| | |
|--|--|
| **Symptom** | Rejected push / merge conflicts |
| **Fix** | `git pull --rebase` (careful); resolve conflicts; avoid force-push to shared `main` |

---

## Marketplace empty / unavailable

| | |
|--|--|
| **Causes** | `MARKETPLACE_PROVIDER=external` without implementation; rate limit 429; not logged in |
| **Fix** | Use `mock`; wait for rate window; check JWT |

---

## Moderation always rejects reels

| | |
|--|--|
| **Expected** | Current policy blocks video/reel publish until a video-capable provider exists |
| **Not a bug** | Documented behavior in moderation service |
