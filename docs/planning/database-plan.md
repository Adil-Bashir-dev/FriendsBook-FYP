# FriendsBook — Database Plan

**Source of truth:** SDD §8 Data Design, SRS functional/use-case rules  
**Status:** Planning only (no Mongoose schemas implemented)  
**Date:** 2026-08-09

---

## 1. Storage Strategy Overview

MongoDB Atlas, document-oriented design. Related data is embedded or referenced based on access patterns (SDD §8).

| Entity | Storage | Justification (SDD) |
|--------|---------|---------------------|
| User | Collection | Independent; referenced widely |
| Post | Collection | Large docs; frequent independent queries |
| Comment | Collection | Many-to-one with Post; independent querying |
| Reel | Collection | Short-form video content |
| Story | Collection | TTL required for auto-expiry |
| Message | Collection | High write volume; index by conversation |
| Conversation | Collection | Links participants to messages |
| Notification | Collection | High write; user-specific queries |
| FriendRequest | Collection | Status tracking |
| ModerationQueue | Collection | Audit trail / review workflow |
| MarketplaceCache | Collection | TTL cache (1 hour) |

**Temporary OTP storage:** SDD §9.1 allows Redis **or** temporary collection. Decision required.

---

## 2. Collections, Fields, Relationships

> Field lists below are taken from SDD §8.3. Additional fields implied by algorithms/SRS are listed separately as **gaps** (not silently added as decided schema).

### 2.1 User

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | PK |
| `fullName` | String | |
| `email` | String | Unique |
| `passwordHash` | String | bcrypt |
| `googleId` | String (optional) | OAuth |
| `profilePicture` | String (URL) | |
| `bio` | String | |
| `location` | String | Marketplace filtering |
| `interests` | String[] | Marketplace filtering |
| `role` | String | `user` only (admin removed) |
| `isActive` | Boolean | Suspended/banned gating in use cases |
| `createdAt` | Date | |

**Relationships**
- Referenced by Post/Reel/Story/Message/Notification/FriendRequest
- Social graph relationships (friends/followers/following/blocks) are **used in algorithms** (`getFollowers`, friend checks) but **not fully listed** in User data dictionary — see gaps

**Indexes (SDD §8.2)**
- Unique: `email`
- Index: `googleId`

### 2.2 Post

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | PK |
| `authorId` | ObjectId → User | |
| `content` | String | Max 2000 chars (SRS/SDD) |
| `mediaUrls` | String[] | |
| `mediaType` | String | `image` or `video` |
| `likes` | ObjectId[] → User | |
| `dislikes` | ObjectId[] → User | |
| `commentCount` | Number | Cached |
| `isDeleted` | Boolean | Soft delete (FR-PC-2: retain 30 days) |
| `createdAt` | Date | |
| `updatedAt` | Date | |

**Relationships**
- Author → User
- Comments → separate Comment collection (1:N)
- ModerationQueue.contentId may reference Post

**Indexes**
- Compound `{ authorId: 1, createdAt: -1 }`
- `createdAt`

**Gap:** `createPost()` PDL uses `status` (`PENDING_MODERATION`, `NEEDS_REVIEW`, `PUBLISHED`) not present in dictionary.

### 2.3 Comment (storage strategy only; no full dictionary section)

SDD §8.1 lists Comment as its own collection. Traceability references `Comment.addComment()`.

**Minimum fields implied by SRS/SDD usage (to confirm):**
- `_id`, `postId` → Post, `authorId` → User, `content`, `createdAt`, moderation-related status if needed, soft-delete optional

> Full Comment attribute table is missing from SDD §8.3 — ambiguity.

### 2.4 Reel

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `authorId` | ObjectId → User | |
| `caption` | String | |
| `videoUrl` | String | |
| `likes` | ObjectId[] → User | |
| `views` | Number | |
| `createdAt` | Date | |

**SRS constraints (FR-PC-6):** MP4, max 60s, max 50MB; AI moderation required.

### 2.5 Story

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `authorId` | ObjectId → User | |
| `mediaUrl` | String | |
| `mediaType` | String | `image` \| `video` |
| `viewers` | Array<{ userId, viewedAt }> | Owner-only visibility of list |
| `expiresAt` | Date | 24h from creation |
| `createdAt` | Date | |

**Indexes**
- TTL on `expiresAt` (`expireAfterSeconds: 0`)
- Index on `authorId`

**Ambiguity:** UC-4 allows multiple concurrent stories; FR-ST-1 says only one active story per user.

### 2.6 Conversation

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `participants` | ObjectId[] → User | Friends-only chats |
| `lastMessageId` | ObjectId → Message | |
| `updatedAt` | Date | |

### 2.7 Message

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `conversationId` | ObjectId → Conversation | |
| `senderId` | ObjectId → User | |
| `content` | String | Max 2000 (FR-RC-1) |
| `imageUrl` | String (optional) | Chat image |
| `status` | enum | `sent` \| `delivered` \| `seen` |
| `createdAt` | Date | |

**Indexes**
- Compound `{ conversationId: 1, createdAt: -1 }`

### 2.8 FriendRequest

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `senderId` | ObjectId → User | |
| `receiverId` | ObjectId → User | |
| `status` | enum | `PENDING`, `ACCEPTED`, `REJECTED`, `EXPIRED` |
| `createdAt` | Date | |
| `respondedAt` | Date | |

**SRS:** Rejected/unanswered requests expire after 30 days (FR-SG-2).

### 2.9 Notification

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `recipientId` | ObjectId → User | |
| `type` | enum | `like`, `comment`, `FriendRequest`, `message` (SDD) |
| `referenceId` | ObjectId | Related entity |
| `message` | String | |
| `isRead` | Boolean | |
| (+ implied) `createdAt` | Date | Required by index strategy |

**Indexes**
- Compound `{ recipientId: 1, isRead: 1, createdAt: -1 }`

**Gap:** UC-6 also notifies on follow and accept; dislike notifications appear in FR-NF-1. Enum may need extension after decision.

### 2.10 ModerationQueue

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `contentId` | ObjectId | May be null for blocked-before-create cases in PDL |
| `contentType` | enum | `post`, `comment`, `image`, `reel` (+ stories in UC-4) |
| `contentUrl` | String (optional) | |
| `verdict` | enum | `SAFE`, `UNSAFE`, `LOW_CONFIDENCE` |
| `confidenceScore` | Number | 0–100; threshold example 70% |
| `status` | enum | `PENDING`, `COMPLETED`, `NEEDS_REVIEW` |
| `flaggedBy` | String | `ai` or `user` |
| `reason` | String | |
| `createdAt` | Date | |

**Ambiguity:** Without Admin Dashboard, who resolves `NEEDS_REVIEW`?

### 2.11 MarketplaceCache

| Field | Type | Notes |
|-------|------|-------|
| `_id` | ObjectId | |
| `category` | String | Electronics, Vehicles, etc. |
| `adsData` | Object | Raw external API payload |
| `fetchedAt` | Date | |
| `expiresAt` | Date | +1 hour |

**Indexes**
- TTL on `expiresAt`
- Index on `category`

**Business rule:** Ads are not permanently stored as first-class marketplace entities (UC-7 BR-6).

---

## 3. Relationship Summary (ER-style)

```text
User 1──* Post
User 1──* Reel
User 1──* Story
User 1──* Notification (as recipient)
User *──* User          via FriendRequest (mutual friends) and Follow edges (TBD storage)
Post 1──* Comment
User 1──* Comment
User *──* Conversation  (participants[])
Conversation 1──* Message
Message *──1 User       (sender)
Post/Comment/Reel/Image ── ModerationQueue (contentId/contentType)
MarketplaceCache        standalone TTL cache (no permanent Ad entity)
```

---

## 4. Indexing Strategy (from SDD §8.2)

| Collection | Index |
|------------|-------|
| User | unique `email`; `googleId` |
| Post | `{ authorId: 1, createdAt: -1 }`; `createdAt` |
| Story | TTL `expiresAt`; `authorId` |
| Message | `{ conversationId: 1, createdAt: -1 }` |
| Notification | `{ recipientId: 1, isRead: 1, createdAt: -1 }` |
| MarketplaceCache | TTL `expiresAt`; `category` |

**Recommended additional indexes (planning suggestion only, validate in implementation):**
- FriendRequest `{ senderId, receiverId, status }`
- Comment `{ postId: 1, createdAt: 1 }`
- ModerationQueue `{ status: 1, createdAt: -1 }`

---

## 5. TTL / Lifecycle Rules

| Data | Lifecycle rule | Source |
|------|----------------|--------|
| Story | Delete ~24h via TTL (`expiresAt`) | FR-ST-2, UC-4 |
| MarketplaceCache | Expire 1h | FR-MP-3, SDD |
| OTP | Expire 10 minutes (registration); password-reset duration conflict | UC-1 / FR-AU-5 |
| Soft-deleted posts | Hidden; retained 30 days | FR-PC-2 |
| Friend requests | Expire after 30 days if not accepted | FR-SG-2 |
| JWT access / refresh | 15m / 7d | UC-2, SEC-2 |

---

## 6. Media Storage (Outside MongoDB)

SDD algorithms upload media to **CloudStorage** and store URLs in MongoDB. MongoDB stores references only.

Plan: keep binary media out of BSON documents; store URLs on Post/Reel/Story/Message/User.profilePicture.

Provider not named in docs — decision required.

---

## 7. Database Gaps / Ambiguities (Do Not Resolve Here)

1. **Comment** collection lacks a full data dictionary section.
2. **User** missing explicit `friends`, `followers`, `following`, `blockedUsers`, refresh-token hash, password history fields despite SRS/SDD behavior.
3. **Post.status** used in PDL but absent from dictionary.
4. **Story** contentType for moderation may need inclusion in ModerationQueue enum.
5. **Notification.type** enum incomplete vs follow/dislike/accept events.
6. **OTP temporary store** Redis vs Mongo collection.
7. SDD §8.3 numbering glitch: MarketplaceCache attributes appear under FriendRequest heading before §8.3.3 title.
8. Soft-delete purge job for posts after 30 days not designed.
9. Password history for “last 3 passwords” (FR-AU-5) has no collection/fields.

---

## 8. Database Work by Milestone (Summary)

| Milestone | DB work |
|-----------|---------|
| M0 | Atlas cluster, environments, connection strategy |
| M1 Auth | User (+ temp OTP store), auth indexes |
| M2 Social | FriendRequest; user graph fields once decided |
| M3 Notifications | Notification collection + indexes |
| M4 Posts/Comments/Reels | Post, Comment, Reel + indexes |
| M5 Moderation | ModerationQueue (+ post status fields if adopted) |
| M6 Stories | Story + TTL |
| M7 Chat | Conversation, Message + indexes |
| M8 Marketplace | MarketplaceCache + TTL |
| M9 Hardening | Remaining indexes, TTL verification, backup checks |
)
