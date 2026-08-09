# FriendsBook — Requirements Checklist

**Sources:** SRS v1.0, SDD v1.0, FYP Proposal (as cited by SRS; PDF text not fully extractable in this planning pass)  
**Status:** Planning checklist only  
**Date:** 2026-08-09

Legend: `[ ]` not started · planning maps requirement to milestone; implementation comes later.

---

## 1. Explicitly Out of Scope / Excluded

| Item | Evidence | Planning action |
|------|----------|-----------------|
| Admin Dashboard | SRS/SDD Application Evaluation History | Do not design/implement admin UI/APIs |
| Native mobile apps | SRS CO-7 | Web only; responsive web still required (USE-4) |
| In-platform payments / transactions | UC-7 BR-4 | External links only |
| Hosted first-party marketplace listings | UC-7 BR-1 | Fetch/display external ads only |
| Advanced enterprise recommendation systems | SRS CO-8 | Out of scope |
| Highly sophisticated AI moderation engines | SRS CO-8 | Use external API at practical FYP level |

---

## 2. Use Cases

| ID | Use Case | Milestone | Notes |
|----|----------|-----------|-------|
| UC-1 | Register Account | M1 | OTP + Google alt |
| UC-2 | Login to System | M1 | JWT + reset + Google |
| UC-3 | Create and Manage Posts | M4–M5 | Includes comments/reactions/report/reels + AI |
| UC-4 | Upload and View Stories | M6 | TTL 24h + viewers |
| UC-5 | Real-Time Chat | M7 | Friends-only + presence/typing |
| UC-6 | Send/Accept Friend Requests | M2 | Includes follow/unfollow |
| UC-7 | Browse Marketplace Ads | M8 | External API + cache |
| UC-8 | AI Content Moderation | M5 (core), reused by M4/M6 | Cross-cutting |

---

## 3. Functional Requirements Checklist

### 3.1 Authentication & User Management

| ID | Title | Priority | Milestone | Covered by design? |
|----|-------|----------|-----------|--------------------|
| FR-AU-1 | User Registration | High | M1 | Yes — Auth/User |
| FR-AU-2 | Google OAuth Registration & Login | High | M1 | Yes |
| FR-AU-3 | Email Verification via OTP | High | M1 | Yes |
| FR-AU-4 | User Login with JWT | High | M1 | Yes |
| FR-AU-5 | Password Reset | High | M1 | Yes (OTP duration conflict with UC-2) |

### 3.2 Notification System

| ID | Title | Priority | Milestone | Covered by design? |
|----|-------|----------|-----------|--------------------|
| FR-NF-1 | Notification Generation | Medium | M3 | Yes — Notification module |
| FR-NF-2 | Central Content Interface | High | M4/M6 | Feed composition |
| FR-NF-3 | Real-Time Notification Delivery | Medium | M3/M7 | Socket.io |

### 3.3 Posts, Comments & Reactions

| ID | Title | Priority | Milestone | Covered by design? |
|----|-------|----------|-----------|--------------------|
| FR-PC-1 | Create Post | High | M4 | Yes |
| FR-PC-2 | Delete Post | High | M4 | Soft delete |
| FR-PC-3 | Report Post | Medium | M5 | Moderation queue |
| FR-PC-4 | Like and Dislike Post | High | M4 | Yes |
| FR-PC-5 | Comment on Post | High | M4 | Comment collection gap in SDD dict |
| FR-PC-6 | Upload Reels | High | M4 | Reel entity |
| FR-PC-7 | Timestamp on Content | Medium | M4/M6/M7 | createdAt display |

### 3.4 Stories System

| ID | Title | Priority | Milestone | Covered by design? |
|----|-------|----------|-----------|--------------------|
| FR-ST-1 | Upload Story | High | M6 | Yes |
| FR-ST-2 | 24-Hour Auto-Expiry | High | M6 | TTL index |
| FR-ST-3 | View Story | High | M6 | Yes |
| FR-ST-4 | Story Viewer List | Medium | M6 | Owner-only |

### 3.5 Friends & Social Graph

| ID | Title | Priority | Milestone | Covered by design? |
|----|-------|----------|-----------|--------------------|
| FR-SG-1 | Send Friend Request | High | M2 | Yes |
| FR-SG-2 | Accept or Reject Friend Request | High | M2 | Yes |
| FR-SG-3 | Follow and Unfollow User | Medium | M2 | User graph fields gap |
| FR-SG-4 | Messaging Restriction to Friends | High | M2 + M7 | Enforced in chat |

### 3.6 Real-Time Chat

| ID | Title | Priority | Milestone | Covered by design? |
|----|-------|----------|-----------|--------------------|
| FR-RC-1 | Real-Time Text Messaging | High | M7 | Yes |
| FR-RC-2 | Online and Offline Status | Medium | M7 | Presence |
| FR-RC-3 | Typing Indicator | Medium | M7 | Timing conflict in docs |
| FR-RC-4 | Image Sharing in Chat | Medium | M7 | Format conflict GIF |
| FR-RC-5 | Message Timestamps | Low | M7 | Yes |

### 3.7 Marketplace & Ads

| ID | Title | Priority | Milestone | Covered by design? |
|----|-------|----------|-----------|--------------------|
| FR-MP-1 | Browse Ads by Category | Medium | M8 | Yes |
| FR-MP-2 | Interest and Location-Based Ads | Low | M8 | Needs profile location/interests |
| FR-MP-3 | External API Integration | Medium | M8 | Cache 1h |
| FR-MP-4 | Trending Category Search | Low | M8 | Yes |

### 3.8 AI Moderation

| ID | Title | Priority | Milestone | Covered by design? |
|----|-------|----------|-----------|--------------------|
| FR-AM-1 | AI Moderation for Posts | High | M5 | Yes |
| FR-AM-2 | AI Moderation for Comments | High | M5 | Yes |
| FR-AM-3 | AI Moderation for Images | High | M5/M6 | Posts + stories |
| FR-AM-4 | AI Moderation for Reels | High | M5 | Dependency ID typo in SRS? |

---

## 4. Non-Functional Requirements Checklist

### Usability
| ID | Statement summary | Milestone focus |
|----|-------------------|-----------------|
| USE-1 | Full registration ≤ 3 minutes | M1 / UX polish |
| USE-2 | Feedback within 2 seconds | All UI milestones |
| USE-3 | Plain-language errors | M1+ |
| USE-4 | Responsive desktop/mobile browsers | All frontend |
| USE-5 | Core features findable ≤ 5 minutes | M9 UX validation |

### Performance
| ID | Statement summary | Milestone focus |
|----|-------------------|-----------------|
| PER-1 | 95% pages ≤ 3s load | M9 |
| PER-2 | Chat delivery ≤ 500ms | M7/M9 |
| PER-3 | AI verdict ≤ 3s (conflicts FR-AM-1 10s) | M5/M9 |
| PER-4 | Story TTL cleanup within +5 minutes | M6/M9 |
| PER-5 | Marketplace initial ads ≤ 4s | M8/M9 |
| PER-6 | ≥100 concurrent Socket.io connections | M7/M9 |

### Security
| ID | Statement summary | Milestone focus |
|----|-------------------|-----------------|
| SEC-1 | bcrypt cost ≥ 10 | M1 |
| SEC-2 | JWT 15m / refresh 7d hashed store | M1 |
| SEC-3 | JWT on protected endpoints | M1+ |
| SEC-4 | Login rate limit / lockout | M1 (duration conflict) |
| SEC-5 | HTTPS/TLS 1.2+ | Deploy M10 |
| SEC-6 | Input sanitize (NoSQL/XSS/CSRF) | M1+ hardening |
| SEC-7 | Upload validation (+ malware scan stated) | M4/M6/M7 |
| SEC-8 | CORS allowlist | M1/M10 |
| SEC-9 | Data minimization | Ongoing |
| SEC-10 | Auth event logging | M1 |

### Reliability
| ID | Statement summary | Milestone focus |
|----|-------------------|-----------------|
| REL-1 | 99% uptime peak hours | Hosting M10 |
| REL-2 | Data loss ≤ 0.1%; backups | Atlas config M0/M10 |
| REL-3 | Socket reconnect ≤ 5s backoff | M7 |
| REL-4 | AI failure fallback (**conflicts UC-8 hold-without-publish**) | Decision before M5 |
| REL-5 | Error logging | M1+ |
| REL-6 | Story expiry within +1 hour (**conflicts PER-4 +5 min**) | Decision before M6 |

### Scalability
| ID | Statement summary | Milestone focus |
|----|-------------------|-----------------|
| SCA-1 | Horizontal scaling ready | Architecture M0/M10 |
| SCA-2 | Sharding when >10k users | Future-facing |
| SCA-3 | CDN for static/media | M4/M10 |
| SCA-4 | Socket.io Redis adapter | Optional/hardening |
| SCA-5 | Redis cache ≥40% DB load reduction | Optional/hardening |

---

## 5. Constraints Checklist (SRS §2.3)

| ID | Constraint | Planning compliance |
|----|------------|---------------------|
| CO-1 | MongoDB Atlas primary DB | Yes |
| CO-2 | React frontend + NestJS/Node backend | Yes |
| CO-3 | Socket.io for realtime/presence | Yes |
| CO-4 | JWT + OTP + Google OAuth | Yes |
| CO-5 | External marketplace API limits | Marketplace milestone |
| CO-6 | AI API cost/performance limits | Moderation milestone |
| CO-7 | Web only | Yes |
| CO-8 | No advanced recsys / ultra-sophisticated AI | Yes |

---

## 6. SDD Traceability Coverage Check

SDD §10 matrix maps FR-AU-*, FR-NF-*, FR-PC-*, FR-ST-*, FR-SG-*, FR-RC-*, FR-MP-*, FR-AM-* to design artifacts.

Planning roadmap includes all matrix requirement families. Gaps to watch:
- Comment data dictionary missing
- Social graph fields on User incomplete
- UI-only objects (voice messages, check-in, share, block) not all traced to FRs

---

## 7. Roadmap vs SRS Coverage Matrix

| SRS area | Roadmap milestones | Gap risk |
|----------|--------------------|----------|
| Auth | M1 | OTP reset duration inconsistency |
| Notifications | M3 | Follow/dislike types vs enum |
| Posts/Comments/Reels | M4 | Media limit inconsistencies |
| AI Moderation | M5 | REL-4 vs UC-8; no admin review path |
| Stories | M6 | One vs many active stories; size limits; REL-6 vs PER-4 |
| Friends/Follow | M2 | Block feature underspecified |
| Chat | M7 | GIF support; typing timing |
| Marketplace | M8 | Provider choice |
| NFR performance/security/deploy | M9–M10 | Redis/CDN/hosting split |

**Verdict:** Roadmap covers all in-scope SRS functional modules. Non-functional and unresolved conflicts must be decided before the corresponding milestone starts.
)
