# FriendsBook — AI Moderation Guide

Source: `backend/src/modules/moderation/**`

---

## 1. Purpose

Gate **user-generated content** before it becomes publicly visible. There is **no Admin Dashboard** to review queues; behavior is automated per coded policy.

---

## 2. Provider model

DI token: `AI_MODERATION_PROVIDER` (`common/constants/moderation.constants.ts`)

| Provider | Env value | Behavior |
|----------|-----------|----------|
| Mock | `AI_MODERATION_PROVIDER=mock` (default) | Deterministic keyword / marker checks |
| External | `external` | Stub — returns unavailable (HTTP call **not implemented**) |

Files:

- `providers/mock-ai-moderation.provider.ts`
- `providers/external-ai-moderation.provider.ts`
- `moderation.service.ts`

---

## 3. Where moderation is triggered

| Content | Trigger |
|---------|---------|
| Posts (text/images) | Create post path in PostsService |
| Comments | Add comment path |
| Stories | Create story path |
| Reels / video | Evaluated but **rejected** by policy (no frame extraction / video AI) |
| Chat messages | **Not moderated** |
| Marketplace ads | **Not moderated** (external/mock catalog) |

---

## 4. Flow (`evaluateForPublish`)

1. Build moderation request (text and/or image URL, content type).
2. Call provider with timeout (`AI_MODERATION_TIMEOUT_MS`, default **3000**).
3. Interpret verdict + confidence vs threshold (default **70**).
4. Persist queue row(s) in `ModerationQueue`.
5. Return decision to caller: allow publish / reject / hold pending.

### Outcomes (actual policy)

| Situation | Result |
|-----------|--------|
| SAFE + confidence OK | Publish / allow |
| UNSAFE | Reject — not public |
| LOW_CONFIDENCE or confidence &lt; threshold | Treat as reject / needs-review style hold per service logic |
| Timeout / API unavailable | **Fail closed** — content held pending (not published) |
| Video / reel | Always reject with “not supported” style reason |

Exact branching lives in `ModerationService` — read that file when changing policy.

---

## 5. Mock provider controls

Useful for demos/tests (text markers / keywords such as unsafe phrases; special tokens like `__MOCK_UNSAFE__`, `__MOCK_TIMEOUT__`, etc. as implemented in the mock provider). Prefer reading the mock provider file for the full marker list.

---

## 6. Reporting

`POST /api/posts/:id/report` → creates `Report` → `rescanReportedPost` with `flaggedBy: user`.  
If rescan decides unsafe/reject → post soft-hidden (`isDeleted`).

---

## 7. Status API

`GET /api/moderation/status/:contentId` (JWT, owner-only).

Frontend defines `feedApi.getModerationStatus` but **does not currently call it** in UI; create flows show moderation errors from the create response instead.

---

## 8. Environment variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `AI_MODERATION_PROVIDER` | `mock` \| `external` | `mock` |
| `AI_MODERATION_TIMEOUT_MS` | Provider timeout | `3000` |
| `AI_MODERATION_CONFIDENCE_THRESHOLD` | Score cutoff | `70` |
| `AI_MODERATION_API_URL` | Reserved for real provider | empty |
| `AI_MODERATION_API_KEY` | Reserved | empty |

Never expose these to the Vite frontend.

---

## 9. Testing

- Unit: `moderation.service.spec.ts`
- Smoke: `backend/scripts/m5-moderation-smoke.mjs` (server must run)
- Manual: create post containing mock-unsafe markers and confirm rejection toast/error

---

## 10. SRS conflicts (report only)

| Topic | Some docs | Code |
|-------|-----------|------|
| AI failure | REL-4 “don’t block” vs UC-8 hold | **Hold / fail-closed pending** |
| AI time budget | PER-3 ≤3s vs FR ≤10s | Env default **3s** |
| Human review without admin | NEEDS_REVIEW states | No admin tool — pending/reject automation only |
| Cloud vision vendor | Mentioned generally | **Mock default**; external HTTP not wired |
