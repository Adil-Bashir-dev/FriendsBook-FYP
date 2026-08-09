import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiModerationCheckInput,
  AiModerationProvider,
  AiProviderResult,
} from './ai-moderation.provider';

/**
 * Placeholder for a future real external AI API (D1=B).
 * Not used unless AI_MODERATION_PROVIDER=external.
 * Does not expose keys to the client; reads server env only.
 */
@Injectable()
export class ExternalAiModerationProvider implements AiModerationProvider {
  readonly name = 'external';
  private readonly logger = new Logger(ExternalAiModerationProvider.name);

  constructor(private readonly configService: ConfigService) {}

  async check(_input: AiModerationCheckInput): Promise<AiProviderResult> {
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

    // Real HTTP integration intentionally not implemented in M5 FYP scope.
    // Keeping this adapter documents the extension point for a later provider.
    return {
      status: 'API_UNAVAILABLE',
      reason:
        'External AI provider adapter is registered but not wired to a vendor yet',
    };
  }
}
