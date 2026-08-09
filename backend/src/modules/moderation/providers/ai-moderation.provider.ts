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
  check(input: AiModerationCheckInput): Promise<AiProviderResult>;
}
