/** FR-MP-3: cache freshness */
export const MARKETPLACE_CACHE_TTL_MS = 60 * 60 * 1000;

/** FR-MP-3: max external/provider calls per user per minute */
export const MARKETPLACE_MAX_REQUESTS_PER_MINUTE = 100;

/** D9=A default page size */
export const MARKETPLACE_DEFAULT_PAGE_SIZE = 12;
export const MARKETPLACE_MAX_PAGE_SIZE = 50;

/** FR-MP-1 predefined groups */
export const MARKETPLACE_CATEGORIES = [
  'Electronics',
  'Vehicles',
  'Real Estate',
  'Property',
  'Fashion',
  'Home & Garden',
] as const;

/** D4=B demo defaults when profile location/interests empty */
export const MARKETPLACE_DEMO_DEFAULT_LOCATION = 'Lahore';
export const MARKETPLACE_DEMO_DEFAULT_INTERESTS = [
  'Electronics',
  'Vehicles',
] as const;

export const MARKETPLACE_EXTERNAL_DISCLAIMER =
  'You are leaving FriendsBook. Purchases and payments happen on the external marketplace platform.';

export const MARKETPLACE_PROVIDER_TOKEN = 'MARKETPLACE_PROVIDER';
