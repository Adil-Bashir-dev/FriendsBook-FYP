import { Injectable } from '@nestjs/common';

export type ModerationVerdict = 'SAFE' | 'UNSAFE' | 'LOW_CONFIDENCE' | 'UNAVAILABLE';

export type ModerationResult = {
  verdict: ModerationVerdict;
  confidenceScore: number;
  reason: string;
};

/**
 * M4 pass-through moderation (D1=A).
 * Always returns SAFE so content can publish. Real AI integration is M5.
 */
@Injectable()
export class ModerationService {
  async moderateContent(_input: {
    contentType: 'post' | 'comment' | 'image' | 'reel' | 'video';
    text?: string;
    mediaUrls?: string[];
  }): Promise<ModerationResult> {
    return {
      verdict: 'SAFE',
      confidenceScore: 100,
      reason: 'M4 pass-through moderation (AI deferred to M5)',
    };
  }
}
