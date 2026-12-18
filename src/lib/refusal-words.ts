// A refusal from the server in the chosen language (pure). Server Actions answer in English (the
// rules write it so, and logs and tests read it); the form components look the sentence up here.
// {a} and {b} in a sentence stand for a part that changes (a name, a number): it is kept as it was.
// An unknown sentence stays as it is, so a refusal is never lost.

type Words = Record<string, string>;
type Entry = { re: RegExp; names: string[]; key: string };

const cache = new WeakMap<Words, { exact: Map<string, string>; patterns: Entry[] }>();

function index(english: Words) {
  let found = cache.get(english);
  if (found) return found;
  const exact = new Map<string, string>();
  const patterns: Entry[] = [];
  for (const [key, s] of Object.entries(english)) {
    if (!/\{[ab]\}/.test(s)) {
      exact.set(s, key);
      continue;
    }
    const names: string[] = [];
    const source = s
      .split(/(\{[ab]\})/)
      .map((part) => {
        const m = /^\{([ab])\}$/.exec(part);
        if (!m) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        names.push(m[1]);
        return "(.+?)";
      })
      .join("");
    patterns.push({ re: new RegExp(`^${source}$`, "s"), names, key });
  }
  found = { exact, patterns };
  cache.set(english, found);
  return found;
}

export function sayRefusal(message: string, english: Words, chosen: Words): string {
  if (!message || english === chosen) return message;
  const { exact, patterns } = index(english);
  const key = exact.get(message);
  if (key) return chosen[key] ?? message;
  for (const p of patterns) {
    const m = p.re.exec(message);
    if (!m) continue;
    const words = chosen[p.key];
    if (!words) return message;
    const values = Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]]));
    return words.replace(/\{([ab])\}/g, (_, n: string) => values[n] ?? "");
  }
  return message;
}
