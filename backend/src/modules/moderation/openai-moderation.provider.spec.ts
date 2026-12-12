/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await, @typescript-eslint/no-unnecessary-type-assertion */
import { spawnSync } from 'child_process';
import { ConfigService } from '@nestjs/config';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
  localUploadPath,
  sampleVideoFrames,
  uploadsRoot,
} from './media/moderation-media';
import { OpenAiModerationProvider } from './providers/openai-moderation.provider';

// Controlled responses only: no real API calls and no harmful material.
const zeroScores = {
  harassment: 0.001,
  'harassment/threatening': 0.001,
  hate: 0.001,
  sexual: 0.001,
  'sexual/minors': 0.0001,
  violence: 0.002,
};

function respond(result: {
  flagged: boolean;
  categories?: Record<string, boolean>;
  scores?: Record<string, number>;
}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      results: [
        {
          flagged: result.flagged,
          categories: result.categories ?? {},
          category_scores: { ...zeroScores, ...(result.scores ?? {}) },
        },
      ],
    }),
  };
}

describe('OpenAiModerationProvider', () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;
  let settings: Record<string, unknown>;
  let provider: OpenAiModerationProvider;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    settings = {
      'moderation.openaiApiKey': 'test-key',
      'moderation.confidenceThreshold': 70,
      'moderation.videoFrames': 3,
    };
    provider = new OpenAiModerationProvider({
      get: (key: string) => settings[key],
    } as unknown as ConfigService);
  });

  afterAll(() => {
    global.fetch = realFetch;
  });

  it('is unavailable (never safe) without an API key', async () => {
    settings['moderation.openaiApiKey'] = '';
    const result = await provider.check({ contentType: 'post', text: 'hello' });
    expect(result.status).toBe('API_UNAVAILABLE');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('marks clean text safe', async () => {
    fetchMock.mockResolvedValue(respond({ flagged: false }));
    const result: any = await provider.check({
      contentType: 'post',
      text: 'Lovely day at the park',
    });
    expect(result).toMatchObject({ status: 'OK', verdict: 'SAFE' });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.model).toBe('omni-moderation-latest');
    expect(body.input).toEqual([
      { type: 'text', text: 'Lovely day at the park' },
    ]);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
      'Bearer test-key',
    );
  });

  it('returns UNSAFE with categories for a confident flag', async () => {
    fetchMock.mockResolvedValue(
      respond({
        flagged: true,
        categories: { 'harassment/threatening': true },
        scores: { 'harassment/threatening': 0.93 },
      }),
    );
    const result: any = await provider.check({
      contentType: 'post',
      text: 'test fixture',
    });
    expect(result).toMatchObject({
      status: 'OK',
      verdict: 'UNSAFE',
      confidenceScore: 93,
      categories: ['harassment/threatening'],
    });
    expect(result.categoryScores['harassment/threatening']).toBe(93);
  });

  it('returns LOW_CONFIDENCE for a weak flag', async () => {
    fetchMock.mockResolvedValue(
      respond({
        flagged: true,
        categories: { harassment: true },
        scores: { harassment: 0.45 },
      }),
    );
    const result: any = await provider.check({
      contentType: 'post',
      text: 'test fixture',
    });
    expect(result.verdict).toBe('LOW_CONFIDENCE');
  });

  it('treats HTTP errors and timeouts as unavailable', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({}),
    });
    expect(
      (await provider.check({ contentType: 'post', text: 'x' })).status,
    ).toBe('API_UNAVAILABLE');
    fetchMock.mockRejectedValue(
      Object.assign(new Error('timeout'), { name: 'TimeoutError' }),
    );
    expect(
      (await provider.check({ contentType: 'post', text: 'x' })).status,
    ).toBe('API_UNAVAILABLE');
  });

  it('sends uploaded images as data URLs, one request per image', async () => {
    mkdirSync(uploadsRoot(), { recursive: true });
    const names = [
      `mod-spec-a-${Date.now()}.png`,
      `mod-spec-b-${Date.now()}.png`,
    ];
    names.forEach((name) =>
      writeFileSync(join(uploadsRoot(), name), Buffer.from([137, 80, 78, 71])),
    );
    fetchMock.mockResolvedValue(respond({ flagged: false }));
    try {
      const result: any = await provider.check({
        contentType: 'image',
        text: 'caption',
        mediaUrls: names.map((name) => `http://localhost:3000/uploads/${name}`),
      });
      expect(result.verdict).toBe('SAFE');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const first = JSON.parse(fetchMock.mock.calls[0][1].body).input;
      expect(first[0]).toEqual({ type: 'text', text: 'caption' });
      expect(first[1].image_url.url.startsWith('data:image/png;base64,')).toBe(
        true,
      );
      const second = JSON.parse(fetchMock.mock.calls[1][1].body).input;
      expect(second).toHaveLength(1);
    } finally {
      names.forEach((name) =>
        rmSync(join(uploadsRoot(), name), { force: true }),
      );
    }
  });

  it('holds content when an image file cannot be read', async () => {
    const result = await provider.check({
      contentType: 'image',
      mediaUrls: ['http://localhost:3000/uploads/does-not-exist.png'],
    });
    expect(result.status).toBe('API_UNAVAILABLE');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('only maps our own upload URLs to files', () => {
    expect(localUploadPath('http://localhost:3000/uploads/a.png')).toBe(
      join(uploadsRoot(), 'a.png'),
    );
    expect(
      localUploadPath('http://localhost:3000/uploads/../secret.txt'),
    ).toBeNull();
    expect(localUploadPath('https://example.com/other/a.png')).toBeNull();
  });

  describe('video frames (real ffmpeg)', () => {
    const name = `mod-spec-video-${Date.now()}.mp4`;
    const path = join(uploadsRoot(), name);
    const url = `http://localhost:3000/uploads/${name}`;

    beforeAll(() => {
      mkdirSync(uploadsRoot(), { recursive: true });
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ffmpeg = require('ffmpeg-static') as string;
      // A 4-second synthetic colour-bar test pattern: a safe fixture.
      const made = spawnSync(ffmpeg, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=4:size=320x240:rate=10',
        '-pix_fmt',
        'yuv420p',
        path,
      ]);
      if (made.status !== 0)
        throw new Error(
          `could not create test video: ${made.stderr?.toString()}`,
        );
    }, 60000);

    afterAll(() => rmSync(path, { force: true }));

    it('samples JPEG frames across the video', async () => {
      const frames = await sampleVideoFrames(url, 3);
      expect(frames).toHaveLength(3);
      frames.forEach((frame) =>
        expect(frame.startsWith('data:image/jpeg;base64,')).toBe(true),
      );
      expect(new Set(frames).size).toBe(3);
    }, 60000);

    it('checks every sampled frame and flags the video if any frame is unsafe', async () => {
      fetchMock
        .mockResolvedValueOnce(respond({ flagged: false }))
        .mockResolvedValueOnce(
          respond({
            flagged: true,
            categories: { 'violence/graphic': true },
            scores: { 'violence/graphic': 0.9 },
          }),
        )
        .mockResolvedValueOnce(respond({ flagged: false }));
      const result: any = await provider.check({
        contentType: 'reel',
        text: 'my clip',
        mediaUrls: [url],
        hasVideo: true,
      });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(result).toMatchObject({
        verdict: 'UNSAFE',
        categories: ['violence/graphic'],
      });
      expect(result.reason).toContain('3 images/frames');
    }, 60000);
  });
});
