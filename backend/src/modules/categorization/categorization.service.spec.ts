import { Types } from 'mongoose';
import { CategorizationService } from './categorization.service';
import {
  CategoryAiClient,
  CategoryAiUnavailableError,
} from './category-ai.client';

describe('CategorizationService', () => {
  let queue: Array<Record<string, unknown>>;
  let postModel: Record<string, jest.Mock>;
  let ai: { isConfigured: jest.Mock; classify: jest.Mock };
  let service: CategorizationService;

  const exec = (result: unknown) => ({ exec: () => Promise.resolve(result) });
  const update = (call = 0) =>
    (postModel.updateOne.mock.calls as unknown[][])[call][1] as {
      $set: Record<string, unknown>;
      $inc?: Record<string, number>;
    };

  beforeEach(() => {
    queue = [];
    postModel = {
      findOneAndUpdate: jest.fn(() => exec(queue.shift() ?? null)),
      updateOne: jest.fn(() => exec({})),
      updateMany: jest.fn(() => exec({})),
    };
    const reelModel = {
      findOneAndUpdate: jest.fn(() => exec(null)),
      updateMany: jest.fn(() => exec({})),
    };
    ai = { isConfigured: jest.fn(() => true), classify: jest.fn() };
    service = new CategorizationService(
      postModel as never,
      reelModel as never,
      ai as never,
      { get: () => 0 } as never,
    );
    jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
  });

  const item = (content: string, mediaUrls: string[] = []) => ({
    _id: new Types.ObjectId(),
    categoryAttempts: 1,
    content,
    mediaUrls,
  });

  it('stores the category the AI chose', async () => {
    queue = [item('New laptop')];
    ai.classify.mockResolvedValue('technology');
    expect(await service.runOnce()).toBe(1);
    expect(update().$set).toMatchObject({
      category: 'technology',
      categoryStatus: 'completed',
    });
  });

  it('marks a failed item for retry without giving it a category', async () => {
    queue = [item('a'), item('b')];
    ai.classify
      .mockRejectedValueOnce(new Error('unclear answer'))
      .mockResolvedValueOnce('travel');
    expect(await service.runOnce()).toBe(1);
    expect(update().$set).toMatchObject({ categoryStatus: 'failed' });
    expect(update().$set).not.toHaveProperty('category');
    expect(
      (update().$set.categoryNextAttemptAt as Date).getTime(),
    ).toBeGreaterThan(Date.now());
  });

  it('stops while the AI service is down and does not blame the item', async () => {
    queue = [item('a'), item('b')];
    ai.classify.mockRejectedValue(new CategoryAiUnavailableError('HTTP 429'));
    expect(await service.runOnce()).toBe(0);
    expect(ai.classify).toHaveBeenCalledTimes(1);
    expect(update().$inc).toEqual({ categoryAttempts: -1 });
    expect(await service.runOnce()).toBe(0);
    expect(ai.classify).toHaveBeenCalledTimes(1);
  });

  it('uses the text when the media cannot be read, and fails with neither', async () => {
    queue = [
      item('Beach day', ['http://x/uploads/missing.jpg']),
      item('', ['http://x/uploads/missing.jpg']),
    ];
    ai.classify.mockResolvedValue('travel');
    expect(await service.runOnce()).toBe(1);
    expect(ai.classify).toHaveBeenCalledTimes(1);
    expect(ai.classify).toHaveBeenCalledWith('Beach day', []);
    expect(update(1).$set).toMatchObject({ categoryStatus: 'failed' });
  });

  it('does nothing without an AI key', async () => {
    ai.isConfigured.mockReturnValue(false);
    queue = [item('a')];
    expect(await service.runOnce()).toBe(0);
    expect(postModel.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('CategoryAiClient', () => {
  const client = new CategoryAiClient({
    get: (key: string) =>
      ({
        'categorization.apiUrl': 'http://ai.test/v1',
        'categorization.apiKey': 'key',
        'categorization.model': 'm',
      })[key],
  } as never);
  const reply = (status: number, body: unknown) =>
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(body), { status }));
  const answer = (content: string) => ({ choices: [{ message: { content } }] });

  afterEach(() => jest.restoreAllMocks());

  it('returns a known category', async () => {
    reply(200, answer('{"category":"travel"}'));
    await expect(client.classify('x', [])).resolves.toBe('travel');
  });

  it.each(['{"category":"politics"}', 'travel', ''])(
    'refuses the answer %p',
    async (content) => {
      reply(200, answer(content));
      const failure = await client.classify('x', []).catch((e: unknown) => e);
      expect(failure).toBeInstanceOf(Error);
      expect(failure).not.toBeInstanceOf(CategoryAiUnavailableError);
    },
  );

  it.each([401, 429, 500])('treats HTTP %d as an outage', async (status) => {
    reply(status, { error: { code: 'nope' } });
    await expect(client.classify('x', [])).rejects.toBeInstanceOf(
      CategoryAiUnavailableError,
    );
  });
});
