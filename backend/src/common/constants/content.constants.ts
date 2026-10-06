/** FR-PC-1 / FR-PC-6 media limits (M4 decision D2=A). */
export const POST_TEXT_MAX_LENGTH = 2000;
export const POST_MAX_IMAGES = 10;
export const POST_VIDEO_MAX_BYTES = 10 * 1024 * 1024;
export const POST_VIDEO_MAX_DURATION_SECONDS = 30;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const VIDEO_MAX_DURATION_SECONDS = 60;

export const IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
] as const;

export const VIDEO_MIME_TYPES = ['video/mp4'] as const;

/** Stories: JPG/PNG photos, short MP4 video, or text. */
export const STORY_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'] as const;
export const STORY_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const STORY_VIDEO_MIME_TYPES = ['video/mp4'] as const;
export const STORY_VIDEO_MAX_BYTES = 10 * 1024 * 1024;
export const STORY_VIDEO_MAX_DURATION_SECONDS = 30;
export const STORY_TEXT_MAX_LENGTH = 200;
export const STORY_TEXT_BACKGROUND_COLORS = [
  '#312e81',
  '#6d28d9',
  '#9f1239',
  '#0f766e',
  '#c2410c',
  '#075985',
] as const;
export const STORY_TTL_HOURS = 24;

/** M7 D7=A / FR-RC-1 / FR-RC-4: chat text + JPG/PNG images. */
export const CHAT_TEXT_MAX_LENGTH = 2000;
export const CHAT_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'] as const;
export const CHAT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const CHAT_VIDEO_MIME_TYPES = ['video/mp4'] as const;
export const CHAT_VIDEO_MAX_BYTES = 10 * 1024 * 1024;
export const CHAT_VIDEO_MAX_DURATION_SECONDS = 30;
export const CHAT_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
] as const;
export const CHAT_AUDIO_MAX_BYTES = 10 * 1024 * 1024;
export const CHAT_AUDIO_MAX_DURATION_SECONDS = 60;
/** FR-RC-3 requirement / D3=A */
export const CHAT_TYPING_HIDE_MS = 3000;

/**
 * Soft-deleted posts are hidden from feeds immediately (FR-PC-2).
 * Retention: keep records for 30 days, then purge.
 * Purge job is intentionally deferred (M4 decision D3=C) — document for later milestone.
 */
export const SOFT_DELETE_RETENTION_DAYS = 30;
