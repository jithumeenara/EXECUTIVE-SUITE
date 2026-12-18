// What adding minutes to a programme does to the next one, shown before anybody taps (pure).
// Uses the day check's gap after the programme: its spare time (slack) keeps the buffer.

export type ExtensionImpact =
  | { kind: "none" }
  | { kind: "unknown"; next: { id: string; title: string; start: Date } }
  | { kind: "known"; next: { id: string; title: string; start: Date }; spare: number; buffer: number };

export function extensionImpact(
  gap: { toId: string; slackMinutes: number | null; bufferMinutes: number } | null | undefined,
  next: { id: string; title: string; start: Date } | null | undefined,
): ExtensionImpact {
  if (!next) return { kind: "none" };
  if (!gap || gap.toId !== next.id || gap.slackMinutes === null) return { kind: "unknown", next };
  return { kind: "known", next, spare: gap.slackMinutes, buffer: gap.bufferMinutes };
}

/** ok: the buffer stays; tight: on time, but the buffer is used; late: the next one starts late by `lateBy`. */
export function addMinutesImpact(impact: ExtensionImpact, minutes: number): { tone: "ok" | "tight" | "late" | "unknown"; lateBy: number } {
  if (impact.kind === "none") return { tone: "ok", lateBy: 0 };
  if (impact.kind === "unknown") return { tone: "unknown", lateBy: 0 };
  if (minutes <= impact.spare) return { tone: "ok", lateBy: 0 };
  const late = minutes - impact.spare - impact.buffer;
  return late > 0 ? { tone: "late", lateBy: late } : { tone: "tight", lateBy: 0 };
}
