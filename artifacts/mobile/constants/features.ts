/**
 * Feature switches for the App Store v1 release.
 *
 * v1 is focused on: Today (3 intentions), Habits, Messages (future messages +
 * legacy letters), Vault, Calendar. Everything else stays in the codebase but
 * is hidden from navigation, copy and deep links until switched back on here.
 *
 * Flip a value to `true` to bring a feature back in a later release.
 */
export const FEATURES = {
  aiCoach: false, // AI coach, AI chat, AI affirmations (Claude) + Today affirmation card
  circles: false, // Chosen Family / Circles + invite links
  pulse: false, // What's Good feed (user-generated content)
  community: false, // Community events & gatherings
  familyTree: false,
  people: false, // My Circle (people who shaped you)
  workouts: false,
  tasks: false,
  gratitude: false,
  memories: false,
  memos: false,
  tellYourStory: false,
  timeline: false,
  growthHub: false,
} as const;

export type FeatureKey = keyof typeof FEATURES;

export function isEnabled(key: FeatureKey): boolean {
  return FEATURES[key];
}

/** Route segment (as used under app/(tabs)) → the feature that owns it. */
export const ROUTE_FEATURE: Record<string, FeatureKey> = {
  "ai-chat": "aiCoach",
  "ai-coach": "aiCoach",
  "ai-affirmations": "aiCoach",
  pulse: "pulse",
  "blocked-people": "pulse",
  growth: "growthHub",
  memories: "memories",
  memos: "memos",
  "life/circles": "circles",
  "life/community": "community",
  "life/family-tree": "familyTree",
  "life/people": "people",
  "life/workouts": "workouts",
  "life/tasks": "tasks",
  "life/gratitude": "gratitude",
  "life/tell-your-story": "tellYourStory",
  "life/timeline": "timeline",
  "life/growth": "growthHub",
};

export function isRouteEnabled(route: string): boolean {
  const key = ROUTE_FEATURE[route.replace(/^\/?\(tabs\)\//, "").replace(/^\//, "")];
  return key ? isEnabled(key) : true;
}
