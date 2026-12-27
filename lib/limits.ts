// Caps that keep one group, or one visitor, from draining the credits.
export const MAX_LANGS_PER_GROUP = 3;
export const MAX_MEMBERS_PER_GROUP = 12;
export const MAX_NOTES_PER_MEMBER_PER_SHOW = 10;
/** First build plus three rebuilds per show. */
export const MAX_BUILDS_PER_SHOW = 4;
export const MAX_GROUPS_PER_OWNER = 3;
/** A build still marked "building" after this long has died (functions live 5 minutes). */
export const STALE_BUILD_MS = 5 * 60 * 1000;
