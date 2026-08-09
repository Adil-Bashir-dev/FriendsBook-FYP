# FriendsBook — Database Guide

MongoDB via Mongoose. Connection string: `MONGODB_URI` (typically MongoDB Atlas).

Schemas live under `backend/src/modules/**/schemas/`.

---

## 1. Configuration

- Module: `backend/src/database/database.module.ts`
- Env: `MONGODB_URI=mongodb+srv://...`
- No in-repo seed scripts for production data.

---

## 2. Collections / models

### User (`users`)

**Purpose:** Accounts and profile fields.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| fullName | String | Yes | |
| email | String | Yes | Unique, lowercase |
| passwordHash | String | No | Absent for Google-only |
| googleId | String | No | Indexed |
| profilePicture | String | No | |
| bio | String | No | Default `''` |
| location | String | No | Used by marketplace personalization |
| interests | String[] | Default `[]` | Marketplace personalization |
| role | String | Yes | Default `'user'` |
| isActive | Boolean | Yes | Default `true` |
| failedLoginAttempts | Number | Yes | Lockout |
| lockUntil | Date | No | |
| refreshTokenHash | String | No | bcrypt of refresh JWT |
| createdAt / updatedAt | Date | Yes | timestamps |

**Indexes:** unique `email`; index `googleId`.

**CRUD notes:** Created on OTP verify / Google upsert; login updates lockout/refresh hash; no public DELETE user endpoint.

---

### Otp (`otps`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| email | String | Yes | Indexed |
| code | String | Yes | 6 digits |
| purpose | Enum | Yes | `registration` \| `password_reset` |
| expiresAt | Date | Yes | **TTL index** |
| fullName / passwordHash | String | No | Stashed for registration |
| createdAt | Date | Yes | |

---

### FriendRequest (`friendrequests`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| senderId | ObjectId→User | Yes | Indexed |
| receiverId | ObjectId→User | Yes | Indexed |
| status | Enum | Yes | PENDING, ACCEPTED, EXPIRED |
| respondedAt | Date | No | |
| expiresAt | Date | No | Pending expiry logic in service |
| createdAt / updatedAt | Date | Yes | |

**Index:** `{ senderId, receiverId, status }`.  
Accepted requests represent friendship (queried by `FriendsService.areFriends` / `getFriendIds`).

---

### Follow (`follows`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| followerId | ObjectId→User | Yes | |
| followingId | ObjectId→User | Yes | |
| createdAt | Date | Yes | |

**Unique:** `{ followerId, followingId }`.

---

### Post (`posts`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| authorId | ObjectId→User | Yes | |
| content | String | Yes | Max 2000 |
| mediaUrls | String[] | | |
| mediaType | String | | `none` \| `image` \| `video` |
| likes / dislikes | ObjectId[] | | User ids |
| commentCount | Number | | |
| isDeleted | Boolean | | Soft delete |
| status | Enum | | PENDING_MODERATION, NEEDS_REVIEW, PUBLISHED |
| createdAt / updatedAt | Date | | |

**Indexes:** author+createdAt; createdAt; isDeleted+status+createdAt.

**Delete:** Soft (`isDeleted=true`). 30-day hard purge job is **documented as deferred** in `.env.example` comments — **not implemented**.

---

### Comment (`comments`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| postId | ObjectId→Post | Yes | |
| authorId | ObjectId→User | Yes | |
| content | String | Yes | Max 2000 |
| isDeleted | Boolean | | |
| timestamps | | | |

---

### Report (`reports`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| postId | ObjectId | Yes | Posts only in current API |
| reporterId | ObjectId | Yes | |
| reason | String | Yes | |
| status | String | | Default `RECORDED` |
| createdAt | Date | | |

Triggers moderation rescan in `ModerationService.rescanReportedPost`.

---

### Reel (`reels`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| authorId | ObjectId | Yes | |
| caption | String | | |
| videoUrl | String | Yes | |
| likes | ObjectId[] | | |
| views | Number | | |
| isDeleted | Boolean | | |
| status | Enum | | PENDING_MODERATION, NEEDS_REVIEW, PUBLISHED |
| timestamps | | | |

**Implementation note:** Video/reel content is **rejected by moderation policy** until a video-capable provider exists (cannot publish successfully through the normal gate).

---

### Story (`stories`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| authorId | ObjectId | Yes | |
| mediaUrl | String | Yes | |
| mediaType | String | | `image` |
| viewers | [{ userId, viewedAt }] | | |
| expiresAt | Date | Yes | **TTL** (~24h) |
| status | Enum | | PENDING_MODERATION, PUBLISHED |
| timestamps | | | |

---

### Conversation (`conversations`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| participants | ObjectId[2] | Yes | Sorted unique pair |
| lastMessageId | ObjectId | No | |
| participantStates | [{ userId, unreadCount, lastReadAt? }] | | Per-user unread |
| timestamps | | | |

**Unique index** on `participants`.

---

### Message (`messages`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| conversationId | ObjectId | Yes | |
| senderId | ObjectId | Yes | |
| content | String | | Max 2000 |
| imageUrl | String | No | |
| status | Enum | | `sent` \| `delivered` \| `seen` |
| clientMessageId | String | No | Idempotency |
| timestamps | | | |

**Indexes:** `{ conversationId, createdAt }`; partial unique on `{ conversationId, clientMessageId }`.

Messages are **not** soft-deleted in current code (permanent history).

---

### Notification (`notifications`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| recipientId | ObjectId | Yes | |
| actorId | ObjectId | No | |
| type | Enum | Yes | friend_request, friend_accept, follow, like, dislike, comment, message |
| referenceId | ObjectId/String | No | |
| message | String | Yes | |
| isRead | Boolean | | |
| timestamps | | | |

**Index:** `{ recipientId, isRead, createdAt }`.

---

### ModerationQueue (`moderationqueues`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| contentId | ObjectId | No | May be set after attach |
| contentType | Enum | Yes | post, comment, image, reel, story |
| contentUrl | String | No | |
| verdict | Enum | No | SAFE, UNSAFE, LOW_CONFIDENCE |
| confidenceScore | Number | No | 0–100 |
| status | Enum | Yes | PENDING, COMPLETED, NEEDS_REVIEW |
| flaggedBy | Enum | | `ai` \| `user` |
| reason | String | | |
| timestamps | | | |

---

### MarketplaceCache (`marketplacecaches`)

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| cacheKey | String | Yes | Unique; category\|query\|location |
| category | String | Yes | |
| query | String | | |
| location | String | | |
| adsData | Object | Yes | Cached payload |
| fetchedAt | Date | Yes | |
| expiresAt | Date | Yes | **TTL 1 hour** |

**No permanent Ad/Listing collection** — ads are not first-party inventory.

---

## 3. Relationships (summary)

```text
User 1—* Post, Reel, Story, Comment, Notification, Message(sender)
User *—* User via FriendRequest (ACCEPTED) and Follow
Post 1—* Comment, Report
Conversation *—* User (participants[2]) ; 1—* Message
Content — ModerationQueue (by contentId/type)
MarketplaceCache standalone
```

---

## 4. How data is mutated (patterns)

| Operation | Pattern |
|-----------|---------|
| Create | `model.create` / `new Model().save` in services |
| Read | `find` / `findOne` / `findById` with filters (`isDeleted`, `status`) |
| Update | `save()` on documents or `updateMany` (e.g. seen messages, mark notifications read) |
| Delete | Soft flags for posts/comments/reels; hard delete for cancelled friend requests / clear notifications; TTL auto-removes OTP, stories, marketplace cache |

---

## 5. Important rules enforced in services (not only schema)

- Chat only if `areFriends`.
- Feed shows **PUBLISHED** and non-deleted content for allowed authors.
- Stories expire via TTL (~24h).
- Marketplace does not store permanent ads.
- Refresh tokens stored hashed on User.
