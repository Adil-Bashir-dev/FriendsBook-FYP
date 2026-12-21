'use strict';

const { request, get, getAsUser, session, skip, once } = require('./helpers');
const {
  assertEqual,
  assertTrue,
  assertStatus,
  assertArray,
  assertFields,
} = require('./assertions');

/** A correctly formatted id that belongs to nothing. */
const UNKNOWN_ID = '000000000000000000000000';

const POST_FIELDS = [
  'id',
  'authorId',
  'author',
  'content',
  'mediaUrls',
  'mediaType',
  'reactionCount',
  'commentCount',
  'shareCount',
  'status',
  'category',
  'createdAt',
];

/** A post the test account may see, taken from its own feed. */
const anyVisiblePost = once(async () => {
  const res = await getAsUser('/feed?limit=5');
  assertStatus(res, 200);
  return res.body.posts[0] || skip('the feed has no posts');
});

const ownPosts = once(async () => {
  const res = await getAsUser(`/posts/author/${session.user?.id}`);
  assertStatus(res, 200);
  assertArray(res.body.posts, 'posts');
  return res.body.posts.length ? res.body.posts : skip('this account has no posts');
});

module.exports = {
  name: 'Posts, Reels and Stories',
  tests: [
    {
      name: "A user's posts are returned",
      async run() {
        for (const post of await ownPosts()) {
          assertFields(post, POST_FIELDS, 'post');
          assertEqual(post.authorId, session.user.id, 'post.authorId');
        }
      },
    },
    {
      name: 'Only published posts are returned',
      async run() {
        const hidden = (await ownPosts()).filter((p) => p.status !== 'PUBLISHED' || p.isDeleted);
        assertEqual(hidden.length, 0, 'hidden posts in the list');
      },
    },
    {
      name: 'A single post can be opened and has the right structure',
      async run() {
        const expected = await anyVisiblePost();
        const res = await getAsUser(`/posts/${expected.id}`);
        assertStatus(res, 200);
        assertFields(res.body.post, POST_FIELDS, 'post');
        assertEqual(res.body.post.id, expected.id, 'post.id');
        assertEqual(res.body.post.content, expected.content, 'post.content');
        assertArray(res.body.post.mediaUrls, 'post.mediaUrls');
      },
    },
    {
      name: 'Reaction total matches like + love + smile',
      async run() {
        const post = await anyVisiblePost();
        assertEqual(
          post.reactionCount,
          post.likes.length + post.loves.length + post.smiles.length,
          'reactionCount',
        );
      },
    },
    {
      name: 'Comments of a post are returned',
      async run() {
        const post = await anyVisiblePost();
        const res = await getAsUser(`/posts/${post.id}/comments`);
        assertStatus(res, 200);
        assertArray(res.body.comments, 'comments');
        assertTrue(
          res.body.comments.every((comment) => comment.postId === post.id),
          'every comment should belong to this post',
        );
      },
    },
    {
      name: 'A post that does not exist returns 404',
      async run() {
        assertStatus(await getAsUser(`/posts/${UNKNOWN_ID}`), 404);
      },
    },
    {
      name: 'Reels are returned and respect the page limit',
      async run() {
        const res = await getAsUser('/reels?limit=3');
        assertStatus(res, 200);
        assertArray(res.body.reels, 'reels');
        assertEqual(res.body.limit, 3, 'limit');
        assertTrue(res.body.reels.length <= 3, 'no more than 3 reels should be returned');
        res.body.reels.forEach((reel) =>
          assertFields(reel, ['id', 'authorId', 'videoUrl', 'likeCount', 'category'], 'reel'),
        );
      },
    },
    {
      name: 'Stories list is returned',
      async run() {
        const res = await getAsUser('/stories');
        assertStatus(res, 200);
        assertArray(res.body.rings, 'rings');
      },
    },
    {
      name: 'Reading a post without a token is rejected',
      async run() {
        assertStatus(await get(`/posts/${UNKNOWN_ID}`), 401);
      },
    },
    {
      name: 'Creating a post without a token is rejected',
      async run() {
        assertStatus(await request('POST', '/posts', { body: {} }), 401);
      },
    },
    {
      name: 'Deleting a post without a token is rejected',
      async run() {
        assertStatus(await request('DELETE', `/posts/${UNKNOWN_ID}`), 401);
      },
    },
  ],
};
