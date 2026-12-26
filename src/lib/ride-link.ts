// Links about the vehicle at the other end of a flight or train (update 7). Pure: shared by the pages and the server.
import { istDateKey } from "@/lib/time";

export type RidePurpose = "fill" | "driver";
export const isRidePurpose = (v: unknown): v is RidePurpose => v === "fill" || v === "driver";

/** The driver's link works until so long after the arrival: a flight may be hours late. */
const AFTER = 12 * 3_600_000;
/** Sends one link takes, refused ones too. */
export const RIDE_TRIES = 30;

export type RideLinkState = "open" | "used" | "over";
export function rideLinkState(l: { purpose: string; endedAt: Date | null; usedAt: Date | null }, leg: { arrivesAt: Date; cancelledAt: Date | null }, now: Date): RideLinkState {
  if (l.usedAt) return "used";
  if (l.endedAt || leg.cancelledAt) return "over";
  const until = leg.arrivesAt.getTime() + (l.purpose === "driver" ? AFTER : 0);
  return now.getTime() < until ? "open" : "over";
}

const BEFORE = 12 * 3_600_000;
/**
 * Whom to call is shown on the day itself only: a link sent early tells the time and the place. Soon
 * after midnight the evening before counts too, 12 hours at most: the driver has set out by then.
 */
export const showsPhone = (arrivesAt: Date, now: Date): boolean => istDateKey(now) >= istDateKey(arrivesAt) || now.getTime() >= arrivesAt.getTime() - BEFORE;

export interface RideAnswer {
  driver: string;
  phone: string;
  vehicle: string;
  wait: string;
}
const line = (v: string, max: number) => v.trim().replace(/\s+/g, " ").slice(0, max);
const isPhone = (v: string) => /^[0-9+\-() ]{6,40}$/.test(v) && v.replace(/\D/g, "").length >= 8 && v.replace(/\D/g, "").length <= 15;

/** What was typed on the open page; the name and the phone are needed. */
export function readRideAnswer(f: Record<string, string>): { ok: true; value: RideAnswer } | { ok: false; say: "nameMissing" | "phoneInvalid"; field: string } {
  const value = { driver: line(f.driver ?? "", 120), phone: line(f.phone ?? "", 40), vehicle: line(f.vehicle ?? "", 80), wait: line(f.wait ?? "", 160) };
  if (!value.driver) return { ok: false, say: "nameMissing", field: "driver" };
  if (!isPhone(value.phone)) return { ok: false, say: "phoneInvalid", field: "phone" };
  return { ok: true, value };
}

/** Kept sealed as text; anything else than what was written there reads as nothing. */
export function parseRideAnswer(text: string | null): RideAnswer | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Record<string, unknown>;
    const r = readRideAnswer(Object.fromEntries(["driver", "phone", "vehicle", "wait"].map((k) => [k, typeof v[k] === "string" ? v[k] : ""])));
    return r.ok ? r.value : null;
  } catch {
    return null;
  }
}
