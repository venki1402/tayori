import { GROUP_TYPES, type GroupType } from "@/lib/pipeline/persona";

/** One demo per kind of group. */
export const DEMO_KINDS = GROUP_TYPES;
export const isDemoKind = (value: unknown): value is GroupType => GROUP_TYPES.includes(value as GroupType);

/**
 * The name a visitor has until they give one. They are asked for a real
 * name, and the language they speak, before their first note.
 */
export const GUEST_NAME = "Guest";
