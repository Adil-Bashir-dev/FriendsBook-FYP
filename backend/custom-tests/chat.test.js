'use strict';

const { request, get, getAsUser, session, skip, once } = require('./helpers');
const {
  assertEqual,
  assertTrue,
  assertStatus,
  assertContains,
  assertArray,
  assertFields,
} = require('./assertions');

/** A correctly formatted id that belongs to nothing. */
const UNKNOWN_ID = '000000000000000000000000';

const listConversations = once(async () => {
  const res = await getAsUser('/conversations');
  assertStatus(res, 200);
  assertArray(res.body.conversations, 'conversations');
  return res.body.conversations.length
    ? res.body.conversations
    : skip('this account has no conversation yet');
});

// No message is ever sent, and reading over HTTP does not mark anything as seen.
module.exports = {
  name: 'Chat',
  tests: [
    {
      name: 'Conversation list needs a token',
      async run() {
        assertStatus(await get('/conversations'), 401);
      },
    },
    {
      name: 'Opening a new conversation needs a token',
      async run() {
        assertStatus(await request('POST', '/conversations', { body: {} }), 401);
      },
    },
    {
      name: 'Conversation list is returned for the signed-in user',
      async run() {
        for (const chat of await listConversations()) {
          assertFields(
            chat,
            ['id', 'participants', 'otherUser', 'lastMessage', 'unreadCount', 'otherOnline'],
            'conversation',
          );
          assertEqual(chat.participants.length, 2, 'number of participants');
          assertContains(chat.participants, session.user.id, 'participants');
        }
      },
    },
    {
      name: 'Message history is returned in the right order',
      async run() {
        const [chat] = await listConversations();
        const res = await getAsUser(`/conversations/${chat.id}/messages?limit=20`);
        assertStatus(res, 200);
        assertEqual(res.body.conversationId, chat.id, 'conversationId');
        assertArray(res.body.messages, 'messages');
        res.body.messages.forEach((message, index, all) => {
          assertFields(message, ['id', 'senderId', 'content', 'status', 'createdAt'], 'message');
          assertContains(chat.participants, message.senderId, 'participants');
          assertTrue(
            index === 0 || Date.parse(message.createdAt) >= Date.parse(all[index - 1].createdAt),
            'messages should be oldest first',
          );
        });
      },
    },
    {
      name: 'A conversation that does not exist returns 404',
      async run() {
        const res = await getAsUser(`/conversations/${UNKNOWN_ID}/messages`);
        assertStatus(res, 404);
        assertEqual(res.body.message, 'Conversation not found.', 'message');
      },
    },
    {
      name: 'An invalid conversation id is rejected',
      async run() {
        assertStatus(await getAsUser('/conversations/not-an-id/messages'), 400);
      },
    },
    {
      name: 'People search in Messages returns a list without the user',
      async run() {
        const res = await getAsUser('/conversations/friends?q=a');
        assertStatus(res, 200);
        assertArray(res.body.users, 'users');
        assertTrue(
          res.body.users.every((user) => user.id !== session.user.id),
          'the signed-in user should not be in the results',
        );
      },
    },
  ],
};
