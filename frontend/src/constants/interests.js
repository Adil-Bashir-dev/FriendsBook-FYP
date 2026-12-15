import {
  Briefcase,
  Camera,
  Clapperboard,
  Cpu,
  Dumbbell,
  GraduationCap,
  Plane,
  UtensilsCrossed,
} from 'lucide-react';

// Ids must match backend/src/common/constants/interest.constants.ts.
export const INTERESTS = [
  { id: 'technology', label: 'Technology', Icon: Cpu, tone: 'text-indigo-600' },
  { id: 'education', label: 'Education & Learning', Icon: GraduationCap, tone: 'text-emerald-700' },
  { id: 'entertainment', label: 'Entertainment', Icon: Clapperboard, tone: 'text-rose-600' },
  { id: 'sports_fitness', label: 'Sports & Fitness', Icon: Dumbbell, tone: 'text-sky-700' },
  { id: 'business', label: 'Business & Entrepreneurship', Icon: Briefcase, tone: 'text-amber-700' },
  { id: 'travel', label: 'Travel & Adventure', Icon: Plane, tone: 'text-sky-700' },
  { id: 'food_lifestyle', label: 'Food & Lifestyle', Icon: UtensilsCrossed, tone: 'text-emerald-700' },
  { id: 'fashion_photography', label: 'Fashion & Photography', Icon: Camera, tone: 'text-rose-600' },
];

export const MIN_INTERESTS = 4;
