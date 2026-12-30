// What a Server Action answers: a key of the `refusals` words (both languages), never raw text.
// A clash check may add `lines` (already in the person's language) and `confirm`: the form then
// shows the lines and offers to save anyway (it posts again with anyway=1).
import type { Dictionary } from "@/i18n/dictionaries/en";

export type Say = keyof Dictionary["refusals"];
/** Tapped late: when was it? `onTime`: the time it should have been ("HH:MM"), when that is known and possible. */
export interface AskWhen {
  step: "left" | "arrived";
  onTime: string | null;
  /** Long before the time instead: is it so already? */
  early?: boolean;
}
/** "So many minutes are enough at the programme before it": the question and its button, in the person's language. */
export interface AskEnough {
  say: string;
  yes: string;
  value: string;
}
export type ActionResult = { ok: true; say?: Say } | { ok: false; say: Say; fields?: string[]; lines?: string[]; confirm?: boolean; when?: AskWhen; enough?: AskEnough; /** Agreed to already, sent along with the next answer. */ agreed?: string };
export type ActionState = ActionResult | null;

export const done = (say?: Say): ActionResult => ({ ok: true, say });
export const refuse = (say: Say, fields?: string[]): ActionResult => ({ ok: false, say, fields });
export const askWhen = (when: AskWhen): ActionResult => ({ ok: false, say: when.early ? (when.step === "left" ? "earlyLeft" : "earlyArrived") : when.step === "left" ? "whenLeft" : "whenArrived", when });
/** A clash: the lines to show and a second button that saves anyway. */
export const askAnyway = (lines: string[], more: { enough?: AskEnough; agreed?: string } = {}): ActionResult => ({ ok: false, say: "clash", lines, confirm: true, ...more });
