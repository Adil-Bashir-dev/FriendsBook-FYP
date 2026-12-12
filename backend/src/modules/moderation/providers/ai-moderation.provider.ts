export type AiModerationCheckInput = {
  contentType: 'post' | 'comment' | 'image' | 'reel' | 'video' | 'story';
  text?: string;
  mediaUrls?: string[];
  /** When true, media includes video that this FYP mock cannot moderate. */
  hasVideo?: boolean;
};

export type AiProviderOkResult = {
  status: 'OK';
  verdict: 'SAFE' | 'UNSAFE' | 'LOW_CONFIDENCE';
  confidenceScore: number;
  reason: string;
  /** Violated categories (e.g. "hate/threatening"), when the provider reports them. */
  categories?: string[];
  /** Highest score per category, 0-100, when the provider reports them. */
  categoryScores?: Record<string, number>;
};

export type AiProviderUnavailableResult = {
  status: 'API_UNAVAILABLE';
  reason: string;
};

export type AiProviderResult = AiProviderOkResult | AiProviderUnavailableResult;

/**
 * Pluggable AI moderation adapter (D1=B).
 * Real external providers implement this interface later.
 */
export interface AiModerationProvider {
  readonly name: string;
  /** True when the provider analyses images and sampled video frames itself. */
  readonly checksMedia?: boolean;
  check(input: AiModerationCheckInput): Promise<AiProviderResult>;
}
