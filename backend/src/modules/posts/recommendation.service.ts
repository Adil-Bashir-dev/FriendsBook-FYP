import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CATEGORY_OTHER,
  INTEREST_CATEGORIES,
} from '../../common/constants/interest.constants';
import { FriendsService } from '../friends/friends.service';
import { ReelsService } from '../reels/reels.service';
import { Reel, ReelDocument } from '../reels/schemas/reel.schema';
import { UsersService } from '../users/users.service';
import { PostsService } from './posts.service';
import { Post, PostDocument, PostStatus } from './schemas/post.schema';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export enum Stage {
  /** Matches the viewer's interests. */
  PERSONALIZED = 1,
  /** Everything else, including "other". */
  REMAINING = 2,
}

/** Place of an item in the newest-first order shared by posts and reels. */
type Position = { at: number; id: string };

type Cursor = {
  stage: Stage;
  /** When this run through the feed began. */
  startedAt: number;
  /** Interests at that moment, so a change midway cannot reshuffle the stages. */
  interests: string[];
  after: Position | null;
};

type Entry = { stage: Stage; position: Position } & (
  | { kind: 'post'; doc: PostDocument }
  | { kind: 'reel'; doc: ReelDocument }
);

type Source = {
  kind: 'post' | 'reel';
  filter: Record<string, unknown>;
  after: Position | null;
  buffer: Entry[];
  done: boolean;
};

/**
 * The home feed: matching content first, then everything else, then nothing.
 *
 * An item belongs to stage 1 only if it matched when the run began; anything categorized
 * later falls into stage 2. That never changes during a run, so nothing is shown twice or
 * lost between stages. Access is checked again on every page, whatever the cursor says.
 */
@Injectable()
export class RecommendationService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Reel.name) private readonly reelModel: Model<ReelDocument>,
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
    private readonly postsService: PostsService,
    private readonly reelsService: ReelsService,
  ) {}

  async getFeed(viewerId: string, limit = DEFAULT_LIMIT, rawCursor?: string) {
    const pageSize = Math.min(
      Math.max(Math.floor(limit) || DEFAULT_LIMIT, 1),
      MAX_LIMIT,
    );
    const cursor = rawCursor
      ? this.decodeCursor(rawCursor)
      : await this.startCursor(viewerId);
    const networkIds = await this.friendsService.getFeedAuthorIds(viewerId);

    // One extra item tells whether anything is left after this page.
    const entries: Entry[] = [];
    let stage = cursor.stage;
    let after = cursor.after;
    for (;;) {
      entries.push(
        ...(await this.readStage(
          viewerId,
          stage,
          this.sourcesFor(stage, cursor, networkIds, after),
          pageSize + 1 - entries.length,
        )),
      );
      if (stage === Stage.REMAINING || entries.length > pageSize) break;
      stage = Stage.REMAINING;
      after = null;
    }

    const page = entries.slice(0, pageSize);
    const exhausted = entries.length <= pageSize;
    const last = page[page.length - 1];
    const items = await this.toItems(viewerId, page, networkIds);
    return {
      items,
      nextCursor: exhausted
        ? null
        : this.encodeCursor({
            ...cursor,
            stage: last.stage,
            after: last.position,
          }),
      exhausted,
      posts: items.flatMap((item) => (item.post ? [item.post] : [])),
      reels: items.flatMap((item) => (item.reel ? [item.reel] : [])),
    };
  }

  private async startCursor(viewerId: string): Promise<Cursor> {
    const user = await this.usersService.findById(viewerId);
    return {
      stage: Stage.PERSONALIZED,
      startedAt: Date.now(),
      interests: [...(user?.feedInterests ?? [])],
      after: null,
    };
  }

  private sourcesFor(
    stage: Stage,
    cursor: Cursor,
    networkIds: string[],
    after: Position | null,
  ): Source[] {
    const startedAt = new Date(cursor.startedAt);
    const matching = { $in: cursor.interests };
    const filters: Record<string, unknown>[] =
      stage === Stage.PERSONALIZED
        ? [{ category: matching, categorizedAt: { $lte: startedAt } }]
        : [
            {
              category: {
                $in: [
                  ...INTEREST_CATEGORIES.filter(
                    (id) => !cursor.interests.includes(id),
                  ),
                  CATEGORY_OTHER,
                ],
              },
            },
            { category: matching, categorizedAt: { $gt: startedAt } },
            // Not categorized yet: kept out of community discovery, but friends and followed
            // people's posts were always in this feed and must not vanish if the AI is down.
            {
              category: { $exists: false },
              authorId: { $in: networkIds.map((id) => new Types.ObjectId(id)) },
            },
          ];
    return filters.flatMap((filter) =>
      (['post', 'reel'] as const).map((kind) => ({
        kind,
        filter,
        after,
        buffer: [],
        done: false,
      })),
    );
  }

  /** Merges the sources newest-first until `count` viewable items are found or none remain. */
  private async readStage(
    viewerId: string,
    stage: Stage,
    sources: Source[],
    count: number,
  ): Promise<Entry[]> {
    const access = new Map<string, boolean>();
    const found: Entry[] = [];
    while (found.length < count) {
      await Promise.all(
        sources.map((source) =>
          this.refill(viewerId, stage, source, count + 1, access),
        ),
      );
      const next = sources
        .filter((source) => source.buffer.length > 0)
        .sort((a, b) =>
          this.compare(a.buffer[0].position, b.buffer[0].position),
        )[0];
      if (!next) break;
      found.push(next.buffer.shift()!);
    }
    return found;
  }

  private async refill(
    viewerId: string,
    stage: Stage,
    source: Source,
    batch: number,
    access: Map<string, boolean>,
  ) {
    while (source.buffer.length === 0 && !source.done) {
      const entries = await this.fetchBatch(stage, source, batch);
      if (entries.length < batch) source.done = true;
      if (entries.length === 0) return;
      source.after = entries[entries.length - 1].position;

      const unknown = entries
        .map((entry) => entry.doc.authorId.toString())
        .filter((id) => !access.has(id));
      if (unknown.length) {
        const viewable = await this.friendsService.getViewableProfileIds(
          viewerId,
          unknown,
        );
        unknown.forEach((id) => access.set(id, viewable.has(id)));
      }
      source.buffer = entries.filter((entry) =>
        access.get(entry.doc.authorId.toString()),
      );
    }
  }

  private async fetchBatch(
    stage: Stage,
    source: Source,
    batch: number,
  ): Promise<Entry[]> {
    const filter: Record<string, unknown> = {
      ...source.filter,
      status: PostStatus.PUBLISHED,
      isDeleted: false,
    };
    if (source.after) {
      const at = new Date(source.after.at);
      filter.createdAt = { $lte: at };
      filter.$or = [
        { createdAt: { $lt: at } },
        { _id: { $lt: new Types.ObjectId(source.after.id) } },
      ];
    }
    const sort = { createdAt: -1, _id: -1 } as const;
    if (source.kind === 'post') {
      const docs = await this.postModel
        .find(filter)
        .sort(sort)
        .limit(batch)
        .exec();
      return docs.map((doc) => ({
        kind: 'post',
        stage,
        doc,
        position: this.positionOf(doc),
      }));
    }
    const docs = await this.reelModel
      .find(filter)
      .sort(sort)
      .limit(batch)
      .exec();
    return docs.map((doc) => ({
      kind: 'reel',
      stage,
      doc,
      position: this.positionOf(doc),
    }));
  }

  private async toItems(
    viewerId: string,
    page: Entry[],
    networkIds: string[],
  ) {
    const postIds = page.flatMap((entry) =>
      entry.kind === 'post' ? [entry.doc._id] : [],
    );
    // A post shared by someone the viewer knows keeps its "X shared" line, without a second copy.
    const sharers = await this.friendsService.getViewableProfileIds(
      viewerId,
      networkIds,
    );
    const shares = await this.postsService.latestSharesByPost(postIds, [
      ...sharers,
    ]);
    return Promise.all(
      page.map(async (entry) => {
        const base = {
          createdAt: entry.doc.createdAt,
          stage: entry.stage,
          post: undefined,
          reel: undefined,
        };
        if (entry.kind === 'reel') {
          return {
            ...base,
            itemType: 'reel' as const,
            reel: await this.reelsService.toReelDto(entry.doc, viewerId),
          };
        }
        const share = shares.get(entry.doc._id.toString());
        if (share) {
          const dto = await this.postsService.toShareDto(
            share,
            viewerId,
            entry.doc,
          );
          return {
            ...base,
            itemType: 'share' as const,
            share: dto,
            post: dto.post ?? undefined,
          };
        }
        return {
          ...base,
          itemType: 'post' as const,
          post: await this.postsService.toPostDto(entry.doc, viewerId),
        };
      }),
    );
  }

  private positionOf(doc: {
    _id: Types.ObjectId;
    createdAt?: Date;
  }): Position {
    return { at: doc.createdAt?.getTime() ?? 0, id: doc._id.toString() };
  }

  private compare(a: Position, b: Position) {
    if (a.at !== b.at) return b.at - a.at;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  }

  private encodeCursor(cursor: Cursor) {
    return Buffer.from(
      JSON.stringify([
        cursor.stage,
        cursor.startedAt,
        cursor.interests,
        cursor.after?.at,
        cursor.after?.id,
      ]),
    ).toString('base64url');
  }

  /** The cursor only carries a place in the list; it never grants access to anything. */
  private decodeCursor(raw: string): Cursor {
    try {
      const [stage, startedAt, interests, at, id] = JSON.parse(
        Buffer.from(raw, 'base64url').toString('utf8'),
      ) as [unknown, unknown, unknown, unknown, unknown];
      const isTime = (value: unknown): value is number =>
        typeof value === 'number' &&
        Number.isFinite(new Date(value).getTime());
      if (
        (stage === Stage.PERSONALIZED || stage === Stage.REMAINING) &&
        isTime(startedAt) &&
        isTime(at) &&
        typeof id === 'string' &&
        /^[0-9a-f]{24}$/.test(id) &&
        Array.isArray(interests) &&
        interests.every((item) =>
          (INTEREST_CATEGORIES as readonly unknown[]).includes(item),
        )
      ) {
        return {
          stage,
          startedAt,
          interests: interests as string[],
          after: { at, id },
        };
      }
    } catch {
      // Falls through to the error below.
    }
    throw new BadRequestException('Invalid feed cursor.');
  }
}
