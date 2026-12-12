/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await, @typescript-eslint/no-unnecessary-type-assertion */
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { ModerationRetryService } from './moderation-retry.service';
import { ModerationService } from './moderation.service';
import { ModerationEnforcementService } from './moderation-enforcement.service';
import {
  ModerationContentType,
  ModerationQueueStatus,
} from './schemas/moderation-queue.schema';

function modelWith(docs: any[]) {
  const matches = (doc: any, filter: any) =>
    Object.entries(filter).every(([key, value]) => {
      if (key === '$or') return true;
      if (
        value &&
        typeof value === 'object' &&
        !(value instanceof Types.ObjectId)
      ) {
        if ('$exists' in (value as any))
          return (doc[key] !== undefined) === (value as any).$exists;
        if ('$lt' in (value as any)) return doc[key] < (value as any).$lt;
        return true;
      }
      return String(doc[key]) === String(value);
    });
  return {
    docs,
    findOne: jest.fn((filter: any) => ({
      exec: async () => docs.find((d) => matches(d, filter)) ?? null,
    })),
    findOneAndUpdate: jest.fn((filter: any, update: any) => ({
      exec: async () => {
        const doc = docs.find((d) => matches(d, filter));
        if (!doc) return null;
        Object.assign(doc, update.$set);
        for (const [key, by] of Object.entries(update.$inc ?? {}))
          doc[key] = (doc[key] ?? 0) + (by as number);
        return doc;
      },
    })),
    updateOne: jest.fn((filter: any, update: any) => ({
      exec: async () => {
        const doc = docs.find((d) => matches(d, filter));
        if (doc) Object.assign(doc, update.$set ?? {});
        return {};
      },
    })),
  };
}

describe('ModerationRetryService', () => {
  const authorId = new Types.ObjectId();
  let posts: ReturnType<typeof modelWith>;
  let queue: ReturnType<typeof modelWith>;
  let moderation: { resolvePending: jest.Mock };
  let enforcement: { notifyAuthor: jest.Mock };
  let service: ModerationRetryService;

  beforeEach(() => {
    const postId = new Types.ObjectId();
    posts = modelWith([
      {
        _id: postId,
        authorId,
        content: 'held post',
        mediaUrls: [],
        mediaType: 'none',
        isDeleted: false,
        status: 'PENDING_MODERATION',
      },
    ]);
    queue = modelWith([
      {
        _id: new Types.ObjectId(),
        contentId: postId,
        contentType: ModerationContentType.POST,
        status: ModerationQueueStatus.PENDING,
        retryAttempts: 0,
        reason: 'provider timed out',
      },
    ]);
    moderation = { resolvePending: jest.fn() };
    enforcement = { notifyAuthor: jest.fn() };
    service = new ModerationRetryService(
      queue as any,
      posts as any,
      modelWith([]) as any,
      modelWith([]) as any,
      moderation as unknown as ModerationService,
      enforcement as unknown as ModerationEnforcementService,
      { get: () => 0 } as unknown as ConfigService,
    );
  });

  it('publishes held content once the provider says it is safe', async () => {
    moderation.resolvePending.mockResolvedValue('PUBLISH');
    expect(await service.runOnce()).toBe(1);
    expect(posts.docs[0].status).toBe('PUBLISHED');
    expect(moderation.resolvePending.mock.calls[0][0]).toMatchObject({
      authorId: authorId.toString(),
      input: { contentType: 'post', text: 'held post' },
    });
    expect(enforcement.notifyAuthor).toHaveBeenCalledWith(
      authorId.toString(),
      expect.objectContaining({ status: 'published', contentType: 'post' }),
    );
  });

  it('rejects held content that fails the re-check', async () => {
    moderation.resolvePending.mockResolvedValue('REJECT');
    await service.runOnce();
    expect(posts.docs[0].status).toBe('REJECTED');
    expect(enforcement.notifyAuthor.mock.calls[0][1].status).toBe('rejected');
  });

  it('keeps content hidden while the provider is still unavailable', async () => {
    moderation.resolvePending.mockImplementation(async () => {
      queue.docs[0].lockedUntil = undefined;
      return 'HOLD_PENDING';
    });
    await service.runOnce();
    expect(posts.docs[0].status).toBe('PENDING_MODERATION');
    expect(enforcement.notifyAuthor).not.toHaveBeenCalled();
    expect(queue.docs[0].retryAttempts).toBeGreaterThanOrEqual(1);
  });
});

describe('ModerationService rejection enforcement', () => {
  const makeService = (
    verdict: 'UNSAFE' | 'SAFE',
    enforcement?: { enforce: jest.Mock; attachContent: jest.Mock },
  ) => {
    const queueModel = {
      create: jest.fn(async (data: any) => ({
        _id: new Types.ObjectId(),
        ...data,
      })),
      updateOne: jest.fn(() => ({ exec: async () => ({}) })),
    };
    const provider = {
      name: 'mock',
      check: jest.fn().mockResolvedValue({
        status: 'OK',
        verdict,
        confidenceScore: 96,
        reason: 'fixture',
        categories: verdict === 'UNSAFE' ? ['hate'] : [],
        categoryScores: verdict === 'UNSAFE' ? { hate: 96 } : {},
      }),
    };
    const config = {
      get: (key: string) =>
        key === 'moderation.provider' ? 'mock' : undefined,
    };
    return new ModerationService(
      provider as any,
      queueModel as any,
      {} as any,
      {} as any,
      {} as any,
      config as unknown as ConfigService,
      enforcement as any,
    );
  };

  it('enforces a rejection against the author when one is given', async () => {
    const enforcement = {
      enforce: jest.fn().mockResolvedValue(null),
      attachContent: jest.fn(),
    };
    const authorId = new Types.ObjectId().toString();
    const decision = await makeService(
      'UNSAFE',
      enforcement,
    ).evaluateForPublish({
      contentType: 'post',
      text: 'fixture',
      authorId,
    });
    expect(decision.outcome).toBe('REJECT');
    expect(decision.categories).toEqual(['hate']);
    expect(enforcement.enforce).toHaveBeenCalledWith(
      expect.objectContaining({
        authorId,
        categories: ['hate'],
        categoryScores: { hate: 96 },
      }),
    );
  });

  it('records but does not enforce when no author is given (chat, comments)', async () => {
    const enforcement = { enforce: jest.fn(), attachContent: jest.fn() };
    const decision = await makeService(
      'UNSAFE',
      enforcement,
    ).evaluateForPublish({
      contentType: 'comment',
      text: 'fixture',
    });
    expect(decision.outcome).toBe('REJECT');
    expect(enforcement.enforce).not.toHaveBeenCalled();
  });

  it('never enforces on safe content', async () => {
    const enforcement = { enforce: jest.fn(), attachContent: jest.fn() };
    const decision = await makeService('SAFE', enforcement).evaluateForPublish({
      contentType: 'post',
      text: 'fixture',
      authorId: new Types.ObjectId().toString(),
    });
    expect(decision.outcome).toBe('PUBLISH');
    expect(enforcement.enforce).not.toHaveBeenCalled();
  });

  it('keeps the rejection when enforcement itself fails', async () => {
    const enforcement = {
      enforce: jest.fn().mockRejectedValue(new Error('db down')),
      attachContent: jest.fn(),
    };
    const decision = await makeService(
      'UNSAFE',
      enforcement,
    ).evaluateForPublish({
      contentType: 'post',
      text: 'fixture',
      authorId: new Types.ObjectId().toString(),
    });
    expect(decision.outcome).toBe('REJECT');
  });
});
