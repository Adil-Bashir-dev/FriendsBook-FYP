import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { RecommendationService } from './recommendation.service';

type Doc = {
  _id: Types.ObjectId;
  authorId: Types.ObjectId;
  createdAt: Date;
  category?: string;
  categorizedAt?: Date;
  status: string;
  isDeleted: boolean;
};

const value = (input: unknown) =>
  input instanceof Date
    ? input.getTime()
    : input instanceof Types.ObjectId
      ? input.toString()
      : (input as string | number);

/** Understands just the query operators the feed uses. */
function matches(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, rule]) => {
    if (key === '$or') {
      return (rule as Record<string, unknown>[]).some((part) => matches(doc, part));
    }
    const actual = doc[key];
    if (rule === null || typeof rule !== 'object') return actual === rule;
    return Object.entries(rule).every(([op, expected]) => {
      if (op === '$exists') return (actual !== undefined) === expected;
      if (actual === undefined) return false;
      if (op === '$in') return (expected as unknown[]).map(value).includes(value(actual));
      if (op === '$lte') return value(actual) <= value(expected);
      if (op === '$lt') return value(actual) < value(expected);
      if (op === '$gt') return value(actual) > value(expected);
      throw new Error(`Unexpected operator ${op}`);
    });
  });
}

function fakeModel(docs: Doc[]) {
  return {
    find: (filter: Record<string, unknown>) => {
      let found = docs.filter((doc) => matches(doc, filter));
      const query = {
        sort: () => {
          found = [...found].sort(
            (a, b) =>
              b.createdAt.getTime() - a.createdAt.getTime() ||
              (a._id.toString() < b._id.toString() ? 1 : -1),
          );
          return query;
        },
        limit: (count: number) => {
          found = found.slice(0, count);
          return query;
        },
        exec: () => Promise.resolve(found),
      };
      return query;
    },
  };
}

describe('RecommendationService', () => {
  const viewer = new Types.ObjectId().toString();
  const stranger = new Types.ObjectId().toString();
  const friend = new Types.ObjectId().toString();
  const base = new Date('2026-01-01T00:00:00Z').getTime();

  let posts: Doc[];
  let reels: Doc[];
  let hidden: Set<string>;
  let interests: string[];
  let service: RecommendationService;

  const add = (
    list: Doc[],
    minute: number,
    category?: string,
    extra: Partial<Doc> = {},
  ) => {
    const doc: Doc = {
      _id: new Types.ObjectId(),
      authorId: new Types.ObjectId(stranger),
      createdAt: new Date(base + minute * 60000),
      status: 'PUBLISHED',
      isDeleted: false,
      ...(category
        ? { category, categorizedAt: new Date(base + minute * 60000) }
        : {}),
      ...extra,
    };
    list.push(doc);
    return doc._id.toString();
  };

  const idOf = (item: { post?: unknown; reel?: unknown }) =>
    ((item.post ?? item.reel) as { id: string }).id;

  const readAll = async (limit: number, between?: (page: number) => void) => {
    const ids: string[] = [];
    const stages: number[] = [];
    let cursor: string | undefined;
    for (let page = 1; ; page += 1) {
      const result = await service.getFeed(viewer, limit, cursor);
      ids.push(...result.items.map(idOf));
      stages.push(...result.items.map((item) => item.stage));
      if (result.exhausted) {
        expect(result.nextCursor).toBeNull();
        return { ids, stages };
      }
      expect(result.items).toHaveLength(limit);
      cursor = result.nextCursor!;
      between?.(page);
    }
  };

  beforeEach(() => {
    posts = [];
    reels = [];
    hidden = new Set();
    interests = ['technology', 'travel', 'business', 'education'];
    const toDto = (doc: Doc) => Promise.resolve({ id: doc._id.toString() });
    service = new RecommendationService(
      fakeModel(posts) as never,
      fakeModel(reels) as never,
      {
        findById: () => Promise.resolve({ feedInterests: interests }),
      } as never,
      {
        getFeedAuthorIds: () => Promise.resolve([viewer, friend]),
        getViewableProfileIds: (_viewer: string, ids: string[]) =>
          Promise.resolve(new Set(ids.filter((id) => !hidden.has(id)))),
      } as never,
      {
        latestSharesByPost: () => Promise.resolve(new Map()),
        toPostDto: toDto,
      } as never,
      { toReelDto: toDto } as never,
    );
  });

  it('shows all matching posts and reels, newest first, before anything else', async () => {
    const oldMatch = add(posts, 1, 'technology');
    const newOther = add(posts, 9, 'other');
    const reelMatch = add(reels, 5, 'travel');
    const unmatched = add(reels, 8, 'entertainment');
    const newMatch = add(posts, 7, 'business');

    const { ids, stages } = await readAll(2);

    expect(ids).toEqual([newMatch, reelMatch, oldMatch, newOther, unmatched]);
    expect(stages).toEqual([1, 1, 1, 2, 2]);
  });

  it('pages through equal timestamps without repeating or skipping', async () => {
    const all = [
      ...Array.from({ length: 11 }, () => add(posts, 3, 'technology')),
      ...Array.from({ length: 7 }, () => add(reels, 3, 'other')),
    ];
    const { ids } = await readAll(4);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...all].sort());
  });

  it('is exhausted only when nothing is left, also at an exact page boundary', async () => {
    add(posts, 1, 'technology');
    add(posts, 2, 'other');
    expect((await service.getFeed(viewer, 1)).exhausted).toBe(false);
    expect((await service.getFeed(viewer, 2)).exhausted).toBe(true);
  });

  it('reports an empty community as exhausted', async () => {
    expect(await service.getFeed(viewer, 5)).toMatchObject({
      items: [],
      nextCursor: null,
      exhausted: true,
    });
  });

  it('leaves out deleted, unpublished and inaccessible content', async () => {
    const privateAuthor = new Types.ObjectId();
    hidden.add(privateAuthor.toString());
    add(posts, 1, 'technology', { isDeleted: true });
    add(posts, 2, 'technology', { status: 'REJECTED' });
    add(reels, 3, 'technology', { status: 'PENDING_MODERATION' });
    add(posts, 4, 'technology', { authorId: privateAuthor });
    const visible = add(posts, 5, 'technology');
    expect((await readAll(5)).ids).toEqual([visible]);
  });

  it('checks access again on every page, whatever the cursor says', async () => {
    const author = new Types.ObjectId();
    const ids = [4, 3, 2, 1].map((minute) =>
      add(posts, minute, 'technology', { authorId: author }),
    );
    const result = await readAll(2, () => hidden.add(author.toString()));
    expect(result.ids).toEqual(ids.slice(0, 2));
  });

  it('looks past a long run of inaccessible content instead of ending early', async () => {
    const privateAuthor = new Types.ObjectId();
    hidden.add(privateAuthor.toString());
    for (let i = 0; i < 40; i += 1) {
      add(posts, 100 + i, 'technology', { authorId: privateAuthor });
    }
    const visible = add(posts, 1, 'technology');
    expect((await readAll(3)).ids).toEqual([visible]);
  });

  it('shows uncategorized content only when it comes from friends, as the old feed did', async () => {
    add(posts, 1);
    const fromFriend = add(posts, 2, undefined, {
      authorId: new Types.ObjectId(friend),
    });
    const { ids, stages } = await readAll(5);
    expect(ids).toEqual([fromFriend]);
    expect(stages).toEqual([2]);
  });

  it('does not lose content that is categorized while someone is scrolling', async () => {
    add(posts, 5, 'technology');
    add(posts, 4, 'technology');
    const late = add(posts, 6);
    const { ids } = await readAll(1, (page) => {
      if (page !== 1) return;
      Object.assign(posts[2], {
        category: 'technology',
        categorizedAt: new Date(Date.now() + 1000),
      });
    });
    expect(ids).toHaveLength(3);
    expect(ids[2]).toBe(late);
  });

  it('rejects damaged cursors', async () => {
    for (const cursor of [
      'nonsense',
      Buffer.from('{}').toString('base64url'),
      Buffer.from(
        JSON.stringify([3, 1, [], 1, new Types.ObjectId().toString()]),
      ).toString('base64url'),
      Buffer.from(
        JSON.stringify([1, 1, [{ $ne: 1 }], 1, new Types.ObjectId().toString()]),
      ).toString('base64url'),
    ]) {
      await expect(service.getFeed(viewer, 5, cursor)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
  });
});
