'use strict';

const { get, getAsUser, skip, once } = require('./helpers');
const {
  assertEqual,
  assertTrue,
  assertStatus,
  assertArray,
  assertExists,
  assertFields,
} = require('./assertions');

const PAGE_SIZE = 10;
const MAX_PAGES = 5;

const contentOf = (item) => item.reel || item.post || item.share?.post;
const keyOf = (item) => `${item.itemType === 'reel' ? 'reel' : 'post'}:${contentOf(item)?.id}`;

/** Reads the feed page by page, the way scrolling in the app does. */
const readFeed = once(async () => {
  const items = [];
  let cursor = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = `limit=${PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const res = await getAsUser(`/feed?${query}`);
    assertStatus(res, 200);
    items.push(...res.body.items);
    cursor = res.body.nextCursor;
    if (!cursor) break;
  }
  return items.length ? items : skip('the feed is empty');
});

/** Stage 1 = recommended for the user's interests. Stage 2 = everything else. */
async function recommendedItems() {
  const items = (await readFeed()).filter((item) => item.stage === 1);
  return items.length ? items : skip("nothing matches this user's interests yet");
}

module.exports = {
  name: 'Recommendations (Home Feed)',
  tests: [
    {
      name: 'Recommendation endpoint answers with the expected structure',
      async run() {
        const res = await getAsUser('/feed?limit=5');
        assertStatus(res, 200);
        assertFields(res.body, ['items', 'nextCursor', 'exhausted', 'posts', 'reels'], 'feed');
        assertArray(res.body.items, 'items');
        assertTrue(res.body.items.length <= 5, 'no more than 5 items should be returned');
        assertEqual(res.body.exhausted, res.body.nextCursor === null, 'exhausted');
      },
    },
    {
      name: 'Every item is a valid post, reel or shared post',
      async run() {
        for (const item of await readFeed()) {
          assertTrue(
            ['post', 'reel', 'share'].includes(item.itemType),
            `unknown itemType ${item.itemType}`,
          );
          assertTrue([1, 2].includes(item.stage), `unknown stage ${item.stage}`);
          assertExists(contentOf(item)?.id, 'item content id');
        }
      },
    },
    {
      name: "Recommended items match the user's chosen interests",
      async run() {
        const me = await getAsUser('/users/me');
        assertStatus(me, 200);
        const wrong = (await recommendedItems())
          .map((item) => contentOf(item).category)
          .filter((category) => !me.body.feedInterests.includes(category));
        assertEqual(wrong.join(), '', 'categories outside the interests');
      },
    },
    {
      name: 'Recommended items come before everything else',
      async run() {
        const stages = (await readFeed()).map((item) => item.stage);
        const sorted = [...stages].sort((a, b) => a - b);
        assertEqual(stages.join(), sorted.join(), 'stage order');
      },
    },
    {
      name: 'Recommended items are sorted newest first',
      async run() {
        const times = (await recommendedItems()).map((item) => Date.parse(item.createdAt));
        assertTrue(
          times.every((time, index) => index === 0 || time <= times[index - 1]),
          'each item should be older than the one before it',
        );
      },
    },
    {
      name: 'Scrolling never shows the same item twice',
      async run() {
        const keys = (await readFeed()).map(keyOf);
        assertEqual(new Set(keys).size, keys.length, 'number of different items');
      },
    },
    {
      name: 'An invalid page cursor is rejected',
      async run() {
        const res = await getAsUser('/feed?cursor=wrong');
        assertStatus(res, 400);
        assertEqual(res.body.message, 'Invalid feed cursor.', 'message');
      },
    },
    {
      name: 'Recommendations without a token are rejected',
      async run() {
        assertStatus(await get('/feed'), 401);
      },
    },
  ],
};
