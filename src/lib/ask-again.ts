// A question about this minute that nobody answered (owner, 26 Dec 2026): asked again, once or twice,
// of those on the trip; still nothing, and the PAs are told. The member is never asked twice. Pure.

export const AGAIN_MIN = 15;
/** How often it is asked again when nothing is saved; 0: never, and the PAs are not told. */
export const AGAIN_DEFAULT = 2;

export interface Asked {
  id: string;
  who: "member" | "pa" | "trip";
  /** Null: Telegram has not taken it yet. */
  sentAt: Date | null;
  askedAt: Date | null;
  askedAgain: number;
}

/** Who is asked again now, and whether the PAs are to be told that nobody answered. */
export function againNow(a: { sendFrom: Date; toldAt: Date | null; asked: readonly Asked[] }, rounds: number, now: Date): { ask: string[]; tell: boolean } {
  if (rounds < 1) return { ask: [], tell: false };
  const quiet = (d: Asked) => now.getTime() - (d.askedAt ?? d.sentAt!).getTime() >= AGAIN_MIN * 60_000;
  const got = a.asked.filter((d) => d.sentAt);
  const trip = got.filter((d) => d.who === "trip");
  const pas = got.filter((d) => d.who === "pa");
  const ask = (trip.length ? trip : pas).filter((d) => d.askedAgain < rounds && quiet(d)).map((d) => d.id);
  // Told once: those who have the question already get it again, with the words that nobody answered.
  if (a.toldAt && trip.length) ask.push(...pas.filter((d) => !d.askedAgain && d.sentAt! < a.toldAt!).map((d) => d.id));
  const tell = !a.toldAt && (trip.length > 0 || !pas.length) && now.getTime() - a.sendFrom.getTime() >= AGAIN_MIN * (rounds + 1) * 60_000;
  return { ask, tell };
}
