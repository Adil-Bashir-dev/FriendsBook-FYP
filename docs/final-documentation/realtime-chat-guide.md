# FriendsBook — Realtime & Chat Guide

Covers Socket.io as implemented in:

- `backend/src/modules/notifications/notifications.gateway.ts`
- `backend/src/modules/chat/chat.gateway.ts`
- `backend/src/modules/chat/chat.service.ts`
- `frontend/src/services/socket.js`
- `frontend/src/features/chat/chatSlice.js`
- `frontend/src/pages/ChatPage.jsx`
- `frontend/src/components/layout/AppShell.jsx`

---

## 1. Architecture

- One Socket.io server attached to the Nest HTTP process (same port as API).
- **No Redis adapter** in code (single-instance friendly).
- Connection authenticated with **JWT access token**.
- Each user joins room `user:{userId}`.
- Fanout uses `server.to(userRoom).emit(...)`.

---

## 2. Connection authentication

Client (`socket.js`):

```js
io(SOCKET_URL, { auth: { token: accessToken }, transports: ['websocket', 'polling'] })
```

Server accepts token from:

1. `handshake.auth.token`
2. `Authorization: Bearer …`
3. `query.token`

Invalid/missing token → disconnect.

---

## 3. Online presence

On first socket connect for a user → `presence:update` `{ userId, status: 'online' }` to **friends**.  
On last socket disconnect → `offline` to friends.

Depends on `FriendsService.getFriendIds`.

---

## 4. Chat scope (actual)

| Feature | Status |
|---------|--------|
| 1:1 friends-only | Yes |
| Groups | No |
| REST send message | No (socket primary) |
| REST history / conversations | Yes |
| Typing indicator | Yes (UI hides ~3s) |
| Delivery statuses sent→delivered→seen | Yes |
| Explicit seen ack `chat:ack-seen` | Yes |
| Image messages (JPG/PNG ≤10MB) | Yes (upload REST then socket send) |
| Edit/delete messages | No |
| Voice / emoji picker | No |
| AI moderation on chat | No |

---

## 5. Client → server events

| Event | Payload | Handler |
|-------|---------|---------|
| `chat:send` | `conversationId?`, `recipientId?`, `content?`, `imageUrl?`, `clientMessageId?` | ChatGateway → ChatService.sendMessage; ack `{ ok, message, … }` |
| `chat:typing` | `conversationId`, `isTyping` | Emit to other participant |
| `chat:ack-seen` | `conversationId`, `upToMessageId?` | Marks messages seen, resets unread |
| `chat:active` | `conversationId \| null` | Tracks viewing conversation (notification suppression) |
| `chat:reconnect-sync` | `since?` | Returns sync payload for recent activity |

**Important:** Socket.io `timeout().emit` callbacks use `(err, response)` arity.

---

## 6. Server → client events

| Event | Typical payload | Producers |
|-------|-----------------|-----------|
| `chat:message` | `{ message, conversationId }` | Chat send |
| `chat:status` | delivered/seen updates | Chat service |
| `chat:typing` | `{ conversationId, userId, isTyping }` | Chat gateway |
| `presence:update` | `{ userId, status }` | Notifications gateway |
| `notification:new` | notification DTO | NotificationsService |
| `feed:new_post` | feed item | Posts |
| `reaction:update` | counts | Posts |
| `story:new` | story payload | Stories |

---

## 7. Message flow

1. Optional: `POST /api/conversations` with `friendId` (must be friends).
2. Load history: `GET /api/conversations/:id/messages`.
3. Send: socket `chat:send`.
4. Persist `Message`; bump unread for recipient unless rules say otherwise.
5. If recipient online → status `delivered` and emit; else `sent`.
6. Recipient viewing conversation: may skip MESSAGE notification (`chat:active`).
7. Recipient emits `chat:ack-seen` → status `seen`.

---

## 8. Persistence

- Conversations + messages in MongoDB.
- Unread counts in `conversation.participantStates`.
- Messages retained (no delete API).

---

## 9. Error handling

- Non-friends: Forbidden on conversation create / send.
- Empty message: rejected.
- Socket unauthorized: ack `{ ok: false }` or disconnect.
- Frontend shows toast/error from thunk reject values when socket unavailable.

---

## 10. Notifications interaction

Type `message` notifications created when recipient is **not** actively viewing that conversation (D9 decision in M7). Delivered over REST list + `notification:new` if online.
