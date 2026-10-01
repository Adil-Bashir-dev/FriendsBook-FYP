import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiModerationCheckInput,
  AiModerationProvider,
  AiProviderResult,
} from './ai-moderation.provider';

type ExternalModerationResponse = {
  verdict?: string;
  confidenceScore?: number;
  reason?: string;
  message?: string;
};

@Injectable()
export class ExternalAiModerationProvider implements AiModerationProvider {
  readonly name = 'external';
  private readonly logger = new Logger(ExternalAiModerationProvider.name);

  constructor(private readonly configService: ConfigService) {}

  async check(input: AiModerationCheckInput): Promise<AiProviderResult> {
    const apiKey = this.configService.get<string>('moderation.apiKey') || '';
    const apiUrl = this.configService.get<string>('moderation.apiUrl') || '';

    if (!apiKey || !apiUrl) {
      this.logger.warn(
        'External AI provider selected but AI_MODERATION_API_URL/KEY not configured',
      );
      return {
        status: 'API_UNAVAILABLE',
        reason: 'External AI moderation is not configured',
      };
    }

    const timeoutMs =
      this.configService.get<number>('moderation.timeoutMs') ?? 3000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          contentType: input.contentType,
          text: input.text ?? '',
          mediaUrls: input.mediaUrls ?? [],
          hasVideo: Boolean(input.hasVideo),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        this.logger.warn(
          `External AI moderation HTTP ${response.status} for ${input.contentType}`,
        );
        return {
          status: 'API_UNAVAILABLE',
          reason: `External moderation returned HTTP ${response.status}`,
        };
      }

      const data = (await response.json()) as ExternalModerationResponse;
      const verdict = this.normalizeVerdict(data.verdict);
      if (!verdict) {
        return {
          status: 'API_UNAVAILABLE',
          reason: 'External moderation returned an invalid verdict',
        };
      }

      return {
        status: 'OK',
        verdict,
        confidenceScore:
          typeof data.confidenceScore === 'number' ? data.confidenceScore : 80,
        reason:
          data.reason ||
          data.message ||
          'External moderation provider completed',
      };
    } catch (error) {
      const reason =
        error instanceof Error && error.name === 'AbortError'
          ? 'External moderation timed out'
          : 'External moderation request failed';
      this.logger.warn(`${reason}: ${error instanceof Error ? error.message : error}`);
      return { status: 'API_UNAVAILABLE', reason };
    } finally {
      clearTimeout(timer);
    }
  }

  private normalizeVerdict(
    raw?: string,
  ): 'SAFE' | 'UNSAFE' | 'LOW_CONFIDENCE' | null {
    const value = (raw || '').toUpperCase();
    if (value === 'SAFE' || value === 'UNSAFE' || value === 'LOW_CONFIDENCE') {
      return value;
    }
    return null;
  }
}
