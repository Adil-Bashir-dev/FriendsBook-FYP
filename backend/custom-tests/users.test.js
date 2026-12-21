'use strict';

const { request, get, getAsUser, session } = require('./helpers');
const {
  assertEqual,
  assertTrue,
  assertStatus,
  assertArray,
  assertExists,
  assertFields,
} = require('./assertions');

const PROFILE_FIELDS = [
  'id',
  'fullName',
  'email',
  'profilePicture',
  'coverPhoto',
  'bio',
  'location',
  'interests',
  'feedInterests',
  'profileVisibility',
  'role',
  'isActive',
  'onboardingCompleted',
  'createdAt',
];

module.exports = {
  name: 'User Management',
  tests: [
    {
      name: 'Own profile is returned',
      async run() {
        const res = await getAsUser('/users/me');
        assertStatus(res, 200);
        assertEqual(res.body.id, session.user.id, 'id');
        assertEqual(res.body.email, session.user.email, 'email');
        assertExists(res.body.fullName, 'fullName');
      },
    },
    {
      name: 'Profile has every expected field',
      async run() {
        const res = await getAsUser('/users/me');
        assertStatus(res, 200);
        assertFields(res.body, PROFILE_FIELDS, 'profile');
        assertArray(res.body.feedInterests, 'feedInterests');
        assertTrue(
          ['public', 'private'].includes(res.body.profileVisibility),
          'profileVisibility should be public or private',
        );
        assertEqual(res.body.isActive, true, 'isActive');
      },
    },
    {
      name: 'Profile page endpoint recognises the owner',
      async run() {
        const res = await getAsUser(`/users/${session.user?.id}`);
        assertStatus(res, 200);
        assertEqual(res.body.user.id, session.user.id, 'user.id');
        assertEqual(res.body.relationship.isSelf, true, 'relationship.isSelf');
        assertEqual(res.body.restricted, false, 'restricted');
      },
    },
    {
      name: 'Friends list is returned',
      async run() {
        const res = await getAsUser('/friends');
        assertStatus(res, 200);
        assertArray(res.body.friends, 'friends');
        res.body.friends.forEach((friend) => assertFields(friend, ['id', 'fullName'], 'friend'));
      },
    },
    {
      name: 'User search without a search word is rejected',
      async run() {
        assertStatus(await getAsUser('/users/search'), 400);
      },
    },
    {
      name: 'Reading a profile without a token is rejected',
      async run() {
        const res = await get('/users/me');
        assertStatus(res, 401);
        assertEqual(res.body.message, 'Unauthorized', 'message');
      },
    },
    {
      name: 'Updating a profile without a token is rejected',
      async run() {
        assertStatus(await request('PATCH', '/users/me', { body: {} }), 401);
      },
    },
    {
      name: 'Changing interests without a token is rejected',
      async run() {
        assertStatus(await request('PUT', '/users/me/interests', { body: {} }), 401);
      },
    },
  ],
};
