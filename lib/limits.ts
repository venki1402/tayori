// Caps that keep one group, or one visitor, from draining the credits.
export const MAX_LANGS_PER_GROUP = 3;
export const MAX_MEMBERS_PER_GROUP = 12;
export const MAX_NOTES_PER_MEMBER_PER_SHOW = 10;
/** First build plus three rebuilds per show. */
export const MAX_BUILDS_PER_SHOW = 4;
export const MAX_GROUPS_PER_OWNER = 3;
/** A build still marked "building" after this long has died (functions live 5 minutes). */
export const STALE_BUILD_MS = 5 * 60 * 1000;

// Demo copies: a visitor's private copy of a seeded group. Anyone can make
// one without a code, so each copy is small and the site as a whole has a
// daily ceiling. A visitor who clears their browser gets a new identity;
// the site-wide numbers are the real bound.
export const DEMO_NOTES_PER_SHOW = 3;
/** Shows a visitor may make in one copy, remakes included. */
export const DEMO_BUILDS_PER_COPY = 2;
/**
 * Shows visitors may make across all copies in one day (India time). One
 * costs about ₹3 with one note of the visitor's and up to ₹4.50 with three,
 * so a full day is ₹80 to ₹110: the daily cap usually stops it first.
 */
export const DEMO_BUILDS_PER_DAY = 25;
export const DEMO_COPIES_PER_DAY = 300;
