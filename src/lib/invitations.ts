// Invitation register: labels and the rules shared by the pages, the actions and the dashboard.
// Pure functions (no database), unit-tested in tests/unit/invitations.test.ts.
import type { Tone } from "@/lib/labels";

export const INVITATION_STATUSES = ["RECEIVED", "CONSIDERING", "ACCEPTED", "DECLINED"] as const;
export type InvitationStatusValue = (typeof INVITATION_STATUSES)[number];

export const INVITATION_STATUS: Record<InvitationStatusValue, { label: string; tone: Tone }> = {
  RECEIVED: { label: "Received", tone: "info" },
  CONSIDERING: { label: "Under consideration", tone: "warning" },
  ACCEPTED: { label: "Accepted", tone: "success" },
  DECLINED: { label: "Declined", tone: "neutral" },
};

export const INVITATION_CHANNELS = ["LETTER", "EMAIL", "PHONE", "IN_PERSON", "OTHER"] as const;
export type InvitationChannelValue = (typeof INVITATION_CHANNELS)[number];

export const INVITATION_CHANNEL: Record<InvitationChannelValue, string> = {
  LETTER: "Letter",
  EMAIL: "Email",
  PHONE: "Phone call",
  IN_PERSON: "In person",
  OTHER: "Other",
};

/** Still waiting for a decision. */
export const OPEN_STATUSES: InvitationStatusValue[] = ["RECEIVED", "CONSIDERING"];
export const isOpen = (status: InvitationStatusValue) => OPEN_STATUSES.includes(status);

/** Status changes the office may make by hand. Accepting happens here too; the programme is made afterwards. */
export const INVITATION_TRANSITIONS: Record<InvitationStatusValue, InvitationStatusValue[]> = {
  RECEIVED: ["CONSIDERING", "ACCEPTED", "DECLINED"],
  CONSIDERING: ["RECEIVED", "ACCEPTED", "DECLINED"],
  ACCEPTED: ["CONSIDERING", "DECLINED"],
  DECLINED: ["CONSIDERING", "ACCEPTED"],
};

export const DECISION_NOTE_MAX = 500;
/** Reply-by dates this close (in days, today included) count as "due soon". */
export const REPLY_SOON_DAYS = 3;

export type ReplyUrgency = "overdue" | "today" | "soon" | null;

/**
 * How urgent the reply is. Only for invitations still open or decided but not yet answered.
 * `replyBy` and `today` are calendar dates "YYYY-MM-DD".
 */
export function replyUrgency(inv: { status: InvitationStatusValue; replyBy: string | null; replied: boolean }, today: string): ReplyUrgency {
  if (!inv.replyBy || inv.replied) return null;
  if (inv.replyBy < today) return "overdue";
  if (inv.replyBy === today) return "today";
  const days = Math.round((Date.parse(`${inv.replyBy}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days < REPLY_SOON_DAYS ? "soon" : null;
}

export const REPLY_URGENCY: Record<Exclude<ReplyUrgency, null>, { label: string; tone: Tone }> = {
  overdue: { label: "Reply overdue", tone: "danger" },
  today: { label: "Reply today", tone: "warning" },
  soon: { label: "Reply soon", tone: "warning" },
};

/** Words for the organiser line: "Rotary Club (K. Menon)". */
export function inviter(inv: { fromName: string; organisation: string | null }): string {
  return inv.organisation ? `${inv.organisation} (${inv.fromName})` : inv.fromName;
}
