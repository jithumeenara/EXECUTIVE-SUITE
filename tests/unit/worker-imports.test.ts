import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";

// Found on 26 Dec 2026 in a browser test, never live: the worker (alerts, Telegram) stopped at its start
// because a file it uses read `actorOf` from lib/authz, which loads the sign-in pages. That name comes
// from lib/current-user for everything the worker may reach.

const find = (from: string, name: string) => {
  const base = name.startsWith("@/") ? join("src", name.slice(2)) : name.startsWith(".") ? join(dirname(from), name) : null;
  return base && ["", ".ts", ".tsx", "/index.ts"].map((e) => base + e).find((f) => /\.\w+$/.test(f) && existsSync(f));
};

it("the worker never reaches the sign-in code of the pages", () => {
  const cameFrom = new Map<string, string | null>([["scripts/worker.ts", null]]);
  for (const file of cameFrom.keys()) {
    for (const [, what, name] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s+(?!type\b)([^;]*?)from\s+"([^"]+)"/gm)) {
      // Only types: nothing is loaded.
      const inner = /^\{([^}]*)\}\s*$/.exec(what)?.[1];
      if (inner && inner.split(",").every((x) => !x.trim() || x.trim().startsWith("type "))) continue;
      const to = find(file, name);
      if (to && !cameFrom.has(to)) cameFrom.set(to, file);
    }
  }
  const bad = [...cameFrom.keys()].filter((f) => /[\\/]lib[\\/](authz|auth)\.ts$|[\\/]guarded\.ts$/.test(f));
  expect(bad.map((f) => `${f} <- ${cameFrom.get(f)}`)).toEqual([]);
  expect(cameFrom.size).toBeGreaterThan(50);
});
