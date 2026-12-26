// Which moment "9:50" means when somebody types when they left or arrived. Pure.
import { readClock } from "@/i18n/format";
import type { Clock } from "./alerts";
import { addDaysKey, istDateKey, parseISTDateTime } from "./time";

/** A minute of grace: the clock of a phone and of the server are never quite the same. */
const AHEAD_MS = 60_000;

/** The moment closest to `ref` (when it should have been); null when that is still to come. */
export function momentOf(c: Clock, ref: Date, now: Date): Date | null {
  const day = istDateKey(ref);
  const [h, m] = c.clock.split(":").map(Number);
  const clocks = c.loose && h >= 1 && h <= 12 ? [`${String(h % 12).padStart(2, "0")}:${String(m).padStart(2, "0")}`, `${String((h % 12) + 12).padStart(2, "0")}:${String(m).padStart(2, "0")}`] : [c.clock];
  const all = [-1, 0, 1].flatMap((d) => clocks.map((x) => parseISTDateTime(`${addDaysKey(day, d)}T${x}`))).filter((x): x is Date => x !== null);
  const far = (x: Date) => Math.abs(x.getTime() - ref.getTime());
  // Without AM or PM, one that is still to come cannot be meant when the other one is over.
  const past = all.filter((x) => x.getTime() <= now.getTime() + AHEAD_MS);
  const best = (c.loose ? past : all).sort((a, b) => far(a) - far(b))[0];
  return best && best.getTime() <= now.getTime() + AHEAD_MS && far(best) <= 18 * 3_600_000 ? new Date(Math.min(best.getTime(), now.getTime())) : null;
}

/** A time typed in Telegram: "9:50", "9.50 am", "10 pm", "21:50"; null when it is none. */
export function readTyped(raw: string): Clock | null {
  if (raw.length > 40) return null;
  const text = raw
    .normalize("NFC")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\u0d66-\u0d6f]/g, (c) => String(c.charCodeAt(0) - 0x0d66))
    .trim();
  const clock = readClock(text);
  if (!clock) return null;
  return /[ap]\.?\s*m?\.?$/i.test(text) || Number(clock.slice(0, 2)) > 12 || clock.startsWith("00") ? { clock } : { clock, loose: true };
}
