import { Injectable, Logger } from '@nestjs/common';
import {
  AiModerationCheckInput,
  AiModerationProvider,
  AiProviderResult,
} from './ai-moderation.provider';

/**
 * Deterministic mock provider for FYP/demo and tests (D1=B).
 *
 * Control outcomes via text markers (case-insensitive):
 * - __MOCK_UNSAFE__
 * - __MOCK_SEVERE__   (severe, high-confidence violation: suspends the author)
 * - __MOCK_LOW__
 * - __MOCK_TIMEOUT__  (simulates hang until caller timeout)
 * - __MOCK_UNAVAILABLE__
 * Or unsafe keywords: hate, violence, explicit (demo only)
 */
@Injectable()
export class MockAiModerationProvider implements AiModerationProvider {
  readonly name = 'mock';
  private readonly logger = new Logger(MockAiModerationProvider.name);

  async check(input: AiModerationCheckInput): Promise<AiProviderResult> {
    const text = (input.text || '').toLowerCase();
    const urls = (input.mediaUrls || []).join(' ').toLowerCase();
    const haystack = `${text} ${urls}`;

    if (haystack.includes('__mock_timeout__')) {
      this.logger.debug('Mock provider simulating hang for timeout');
      await new Promise(() => undefined);
    }

    if (haystack.includes('__mock_unavailable__')) {
      return {
        status: 'API_UNAVAILABLE',
        reason: 'Mock provider forced unavailable',
      };
    }

    if (haystack.includes('__mock_severe__')) {
      return {
        status: 'OK',
        verdict: 'UNSAFE',
        confidenceScore: 97,
        reason: 'Mock provider flagged a severe violation',
        categories: ['harassment/threatening'],
        categoryScores: { 'harassment/threatening': 97 },
      };
    }

    if (haystack.includes('__mock_unsafe__')) {
      return {
        status: 'OK',
        verdict: 'UNSAFE',
        confidenceScore: 95,
        reason: 'Mock provider flagged unsafe content',
        categories: ['harassment'],
        categoryScores: { harassment: 95 },
      };
    }

    if (haystack.includes('__mock_low__')) {
      return {
        status: 'OK',
        verdict: 'LOW_CONFIDENCE',
        confidenceScore: 55,
        reason: 'Mock provider returned low confidence',
      };
    }

    if (
      /\b(hate|violence|explicit)\b/.test(haystack) ||
      haystack.includes('unsafe-image')
    ) {
      return {
        status: 'OK',
        verdict: 'UNSAFE',
        confidenceScore: 92,
        reason: 'Mock keyword/vision rule matched unsafe material',
        categories: [
          /\bhate\b/.test(haystack)
            ? 'hate'
            : /\bexplicit\b/.test(haystack)
              ? 'sexual'
              : 'violence',
        ],
      };
    }

    return {
      status: 'OK',
      verdict: 'SAFE',
      confidenceScore: 98,
      reason: 'Mock provider marked content safe',
    };
  }
}
