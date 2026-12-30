// Who sees a private programme whole (owner, 30 Dec 2026; DECISIONS 127): the MP or MLA, and the people
// chosen for that one programme. Everybody else sees that the time is taken and nothing more. Pure.
import { PRIVATE } from "./kinds";

/** What one login or person may see of the private programmes. */
export interface Eyes {
  /** The MP or MLA. */
  whole: boolean;
  /** The programmes they were chosen for. */
  ids: ReadonlySet<string>;
}

/** Sees no private programme at all. */
export const NO_EYES: Eyes = { whole: false, ids: new Set() };

/** This one stays covered for them. */
export const hides = (eyes: Eyes, p: { id: string; kind: string } | null | undefined): boolean => !!p && p.kind === PRIVATE && !eyes.whole && !eyes.ids.has(p.id);

/** As a condition on programmes: only those they may see whole. */
export const openTo = (eyes: Eyes) => (eyes.whole ? {} : { OR: [{ kind: { not: PRIVATE } }, { id: { in: [...eyes.ids] } }] });

/** The value of one tick in the list of who sees it: a login ("u:…") or a person without one ("p:…"). */
export const viewerKey = (v: { userId: string | null; personId: string | null }) => (v.userId ? `u:${v.userId}` : `p:${v.personId}`);

export function readViewer(key: string): { userId: string | null; personId: string | null } | null {
  const m = /^(u|p):([A-Za-z0-9_-]{1,64})$/.exec(key);
  return !m ? null : m[1] === "u" ? { userId: m[2], personId: null } : { userId: null, personId: m[2] };
}
