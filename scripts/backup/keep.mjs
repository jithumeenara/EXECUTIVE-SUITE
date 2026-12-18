// Which nightly backups stay (pure): the newest of each of the last 7 days, 4 weeks and 6 months that
// have one, always the newest, and never fewer because some nights were missed.

/** "2026-12-17T20-30-00Z" in a file's name. */
export const stamp = (now) => now.toISOString().slice(0, 19).replace(/:/g, "-") + "Z";
export const readStamp = (s) => new Date(s.replace(/T(\d\d)-(\d\d)-(\d\d)Z$/, "T$1:$2:$3Z"));

const DAY = 86_400_000;
const day = (d) => d.toISOString().slice(0, 10);
const week = (d) => String(Math.floor((d.getTime() / DAY + 3) / 7)); // weeks begin on a Monday
const month = (d) => d.toISOString().slice(0, 7);

export function keepSets(stamps, { days = 7, weeks = 4, months = 6 } = {}) {
  const newest = [...stamps].sort().reverse();
  const keep = new Set(newest.slice(0, 1));
  for (const [of, count] of [[day, days], [week, weeks], [month, months]]) {
    const seen = new Set();
    for (const s of newest) {
      const k = of(readStamp(s));
      if (seen.has(k)) continue;
      if (seen.size === count) break;
      seen.add(k);
      keep.add(s);
    }
  }
  return keep;
}
