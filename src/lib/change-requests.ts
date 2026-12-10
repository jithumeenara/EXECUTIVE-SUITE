// Programme change approval (master plan FR-07, security plan T4). Pure rules, no database.
//
// Once a programme is confirmed, its official time and venue are a commitment to the organisers.
// A PA who is not the executive's Primary PA cannot move or cancel it directly: the change is saved
// as a request, and the Primary PA, the Lead PA (Admin) or the Global Admin approves or rejects it.
// The system never applies a change on its own.

import type { ProgrammeStatusValue } from "./labels";

/** Statuses whose official time, venue and cancellation need approval. */
export const PROTECTED_STATUSES: ProgrammeStatusValue[] = ["CONFIRMED", "EN_ROUTE", "ONGOING", "COMPLETED", "POSTPONED"];

export const isProtected = (status: ProgrammeStatusValue) => PROTECTED_STATUSES.includes(status);

export const CHANGE_REQUEST_KINDS = ["RESCHEDULE", "CANCEL"] as const;
export type ChangeRequestKind = (typeof CHANGE_REQUEST_KINDS)[number];

export const CHANGE_REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED", "WITHDRAWN"] as const;
export type ChangeRequestStatusValue = (typeof CHANGE_REQUEST_STATUSES)[number];

/** The official fields a request records, as they were and as proposed. */
export interface OfficialFields {
  officialStart: Date;
  officialEnd: Date;
  venueId: string | null;
}

/** JSON shape stored in the request (ISO strings). */
export interface StoredFields {
  officialStart: string;
  officialEnd: string;
  venueId: string | null;
}

export const toStored = (f: OfficialFields): StoredFields => ({ officialStart: f.officialStart.toISOString(), officialEnd: f.officialEnd.toISOString(), venueId: f.venueId });

export function fromStored(value: unknown): OfficialFields | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.officialStart !== "string" || typeof v.officialEnd !== "string") return null;
  const start = new Date(v.officialStart);
  const end = new Date(v.officialEnd);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return { officialStart: start, officialEnd: end, venueId: typeof v.venueId === "string" ? v.venueId : null };
}

export function sameOfficial(a: OfficialFields, b: OfficialFields): boolean {
  return a.officialStart.getTime() === b.officialStart.getTime() && a.officialEnd.getTime() === b.officialEnd.getTime() && a.venueId === b.venueId;
}

/** A reason is required for every request and every cancellation. */
export const MIN_REASON = 5;
export const MAX_REASON = 500;
