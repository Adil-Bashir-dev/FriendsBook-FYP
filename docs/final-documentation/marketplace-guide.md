# FriendsBook — Marketplace Guide

Source: `backend/src/modules/marketplace/**`, `frontend/src/pages/MarketplacePage.jsx`, `frontend/src/features/marketplace/**`

---

## 1. What it is (and is not)

**Implemented:** Authenticated **browse / search / trending / detail** of ads from a **pluggable provider**, with Mongo cache and personalization.

**Not implemented:**

- First-party seller listings
- Payments / checkout
- Order management
- Messaging the seller inside FriendsBook (CTA opens **external URL**)
- Real OLX/eBay/RapidAPI HTTP client (stub only)

---

## 2. Architecture

```text
MarketplacePage → marketplaceApi → MarketplaceController
  → MarketplaceService
      → MarketplaceCache (Mongo TTL 1h)
      → MarketplaceProvider (mock | external stub)
      → UsersService (location / interests)
      → MarketplaceRateLimiter (100/min/user)
```

---

## 3. Providers

Env: `MARKETPLACE_PROVIDER=mock` (default) or `external`.

| Provider | Behavior |
|----------|----------|
| `MockMarketplaceProvider` | In-memory catalog (Electronics, Vehicles, Real Estate, Property, Fashion, Home & Garden) |
| `ExternalMarketplaceProvider` | Throws Service Unavailable — placeholder for future vendor SDK |

---

## 4. Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/marketplace/ads` | Browse (category/location/page/limit) |
| GET | `/api/marketplace/ads/search` | Keyword search |
| GET | `/api/marketplace/trending` | Trending categories |
| GET | `/api/marketplace/ads/:externalId` | Detail |

All require JWT.

---

## 5. Personalization (actual decisions)

- Uses User `location` + `interests` when set.
- If empty: **demo defaults** (location `Lahore`, interests Electronics/Vehicles).
- Frontend location picker sends `location` query only (**not saved** to profile).
- No browsing-history collection.

Widen behavior: if no nearby matches, may return broader results with a message.

---

## 6. Cache

Schema `MarketplaceCache`:

- Key: `category|query|location` (normalized)
- TTL: 1 hour (`expiresAt` TTL index)
- Stores provider payload (`adsData`)

---

## 7. Rate limiting

In-memory per-user limiter: **100** marketplace provider calls / minute (`MarketplaceRateLimiter`). Returns HTTP 429 when exceeded.

---

## 8. Frontend

- Route `/marketplace`
- Redux slice: filters, ads, trending, selected ad modal
- “View on Platform” opens `ad.externalUrl` in a new tab with disclaimer text from API

---

## 9. Environment variables

| Variable | Purpose |
|----------|---------|
| `MARKETPLACE_PROVIDER` | `mock` \| `external` |

No marketplace API key env vars exist yet (mock does not need them).

---

## 10. Limitations for examiners / maintainers

- Demo data is synthetic.
- External provider is not production-ready.
- No create-listing API by design (UC-7 BR-1).
- Profile edit UI for location/interests was deferred (defaults used for demo).
