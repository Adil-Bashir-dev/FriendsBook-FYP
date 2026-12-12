import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  imageDataUrl,
  isVideoUrl,
  sampleVideoFrames,
} from '../media/moderation-media';
import {
  AiModerationCheckInput,
  AiModerationProvider,
  AiProviderResult,
} from './ai-moderation.provider';

const OPENAI_MODERATION_URL = 'https://api.openai.com/v1/moderations';

type ModerationPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

type OpenAiModerationResponse = {
  results?: Array<{
    flagged?: boolean;
    categories?: Record<string, boolean>;
    category_scores?: Record<string, number>;
  }>;
};

/**
 * OpenAI moderation (omni-moderation-latest). Text and images are analysed directly;
 * a video is analysed through frames sampled across its length. Audio is not analysed.
 */
@Injectable()
export class OpenAiModerationProvider implements AiModerationProvider {
  readonly name = 'openai';
  readonly checksMedia = true;
  private readonly logger = new Logger(OpenAiModerationProvider.name);

  constructor(private readonly configService: ConfigService) {}

  isConfigured() {
    return Boolean(
      this.configService.get<string>('moderation.openaiApiKey')?.trim(),
    );
  }

  async check(input: AiModerationCheckInput): Promise<AiProviderResult> {
    const apiKey = this.configService
      .get<string>('moderation.openaiApiKey')
      ?.trim();
    if (!apiKey) {
      return {
        status: 'API_UNAVAILABLE',
        reason: 'OpenAI moderation is not configured',
      };
    }

    let images: string[];
    try {
      images = await this.collectImages(input.mediaUrls ?? []);
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'Media could not be prepared';
      this.logger.warn(`Moderation media preparation failed: ${reason}`);
      return {
        status: 'API_UNAVAILABLE',
        reason: `Media could not be analysed: ${reason}`,
      };
    }

    const text = (input.text ?? '').trim();
    // The API scores one image per request, so each image/frame is its own request.
    const requests: ModerationPart[][] = [];
    if (images.length === 0) {
      if (text) requests.push([{ type: 'text', text }]);
    } else {
      images.forEach((url, index) => {
        const parts: ModerationPart[] = [];
        if (index === 0 && text) parts.push({ type: 'text', text });
        parts.push({ type: 'image_url', image_url: { url } });
        requests.push(parts);
      });
    }
    if (requests.length === 0) {
      return {
        status: 'OK',
        verdict: 'SAFE',
        confidenceScore: 100,
        reason: 'Nothing to analyse',
      };
    }

    const scores: Record<string, number> = {};
    const flagged = new Set<string>();
    for (const parts of requests) {
      const outcome = await this.send(apiKey, parts);
      if (outcome.status !== 'OK') return outcome;
      for (const [category, value] of Object.entries(outcome.scores)) {
        scores[category] = Math.max(
          scores[category] ?? 0,
          Math.round(value * 100),
        );
      }
      outcome.flagged.forEach((category) => flagged.add(category));
    }

    const threshold =
      this.configService.get<number>('moderation.confidenceThreshold') ?? 70;
    const highest = Math.max(0, ...Object.values(scores));
    const categories = [...flagged].sort(
      (a, b) => (scores[b] ?? 0) - (scores[a] ?? 0),
    );
    const analysed = images.length
      ? `text and ${images.length} image${images.length === 1 ? '' : 's'}/frame${images.length === 1 ? '' : 's'}`
      : 'text';

    if (categories.length) {
      const top = Math.max(
        ...categories.map((category) => scores[category] ?? 0),
      );
      return {
        status: 'OK',
        verdict: top >= threshold ? 'UNSAFE' : 'LOW_CONFIDENCE',
        confidenceScore: top,
        reason: `OpenAI moderation flagged ${categories.join(', ')} (${analysed} analysed)`,
        categories,
        categoryScores: scores,
      };
    }

    return {
      status: 'OK',
      verdict: 'SAFE',
      confidenceScore: Math.max(0, 100 - highest),
      reason: `OpenAI moderation found no violation (${analysed} analysed)`,
      categories: [],
      categoryScores: scores,
    };
  }

  private async collectImages(urls: string[]) {
    const frames =
      this.configService.get<number>('moderation.videoFrames') ?? 6;
    const images: string[] = [];
    for (const url of urls) {
      if (isVideoUrl(url)) {
        images.push(...(await sampleVideoFrames(url, frames)));
      } else {
        images.push(await imageDataUrl(url));
      }
    }
    return images;
  }

  private async send(
    apiKey: string,
    input: ModerationPart[],
  ): Promise<
    | { status: 'OK'; scores: Record<string, number>; flagged: string[] }
    | { status: 'API_UNAVAILABLE'; reason: string }
  > {
    const model =
      this.configService.get<string>('moderation.openaiModel') ||
      'omni-moderation-latest';
    try {
      const response = await fetch(OPENAI_MODERATION_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, input }),
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) {
        this.logger.warn(`OpenAI moderation HTTP ${response.status}`);
        return {
          status: 'API_UNAVAILABLE',
          reason:
            response.status === 401
              ? 'OpenAI rejected the API key'
              : `OpenAI moderation returned HTTP ${response.status}`,
        };
      }
      const data = (await response.json()) as OpenAiModerationResponse;
      const result = data.results?.[0];
      if (!result || typeof result.category_scores !== 'object') {
        return {
          status: 'API_UNAVAILABLE',
          reason: 'OpenAI moderation returned no result',
        };
      }
      const flagged = Object.entries(result.categories ?? {})
        .filter(([, hit]) => hit === true)
        .map(([category]) => category);
      return { status: 'OK', scores: result.category_scores, flagged };
    } catch (error) {
      const reason =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
          ? 'OpenAI moderation timed out'
          : 'OpenAI moderation request failed';
      this.logger.warn(
        `${reason}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { status: 'API_UNAVAILABLE', reason };
    }
  }
}
