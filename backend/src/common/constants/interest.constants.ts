/** Topics a user can follow. The same ids are assigned to posts and reels by the AI categorizer. */
export const INTEREST_CATEGORIES = [
  'technology',
  'education',
  'entertainment',
  'sports_fitness',
  'business',
  'travel',
  'food_lifestyle',
  'fashion_photography',
] as const;

export type InterestCategory = (typeof INTEREST_CATEGORIES)[number];

/** Content that fits none of the topics above. Never selectable as an interest. */
export const CATEGORY_OTHER = 'other';

export const CONTENT_CATEGORIES = [
  ...INTEREST_CATEGORIES,
  CATEGORY_OTHER,
] as const;

export type ContentCategory = (typeof CONTENT_CATEGORIES)[number];

export const MIN_INTERESTS = 4;

/** What each category covers, given to the AI so it picks consistently. */
export const CATEGORY_DESCRIPTIONS: Record<ContentCategory, string> = {
  technology:
    'Technology: software, programming, AI, gadgets, computers, engineering, science of devices',
  education:
    'Education & Learning: studying, school, university, courses, tutorials, books, academic knowledge',
  entertainment:
    'Entertainment: films, TV, music, games, celebrities, comedy, memes, performances',
  sports_fitness:
    'Sports & Fitness: matches, teams, athletes, gym, workouts, running, yoga',
  business:
    'Business & Entrepreneurship: startups, companies, marketing, finance, investing, careers',
  travel:
    'Travel & Adventure: trips, destinations, tourism, hiking, landscapes visited, outdoor adventure',
  food_lifestyle:
    'Food & Lifestyle: cooking, recipes, restaurants, home, wellbeing, daily routines',
  fashion_photography:
    'Fashion & Photography: clothing, style, beauty, modelling, cameras, photography as a craft',
  other: 'Other: anything that does not clearly belong to one of the topics above',
};

export enum CategoryStatus {
  PENDING = 'pending',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

export enum ProfileVisibility {
  PUBLIC = 'public',
  PRIVATE = 'private',
}

/** Accounts created before this setting existed have no value: they stay restricted until their owner opts in. */
export function isPublicProfile(user?: { profileVisibility?: string } | null) {
  return user?.profileVisibility === (ProfileVisibility.PUBLIC as string);
}
