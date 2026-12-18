import { SERVER_ONLY, type ClientDictionary, type Dictionary } from "./dictionaries/en";

/**
 * Words only the Global Administrator ever sees. Everybody else gets the dictionary without them, so
 * the page source does not tell that the role exists (src/lib/hidden-admin.ts). Every key named
 * `superadmin` goes too (role name, role help).
 */
const GLOBAL_ADMIN_ONLY = [
  ["users", "form", "handOverNote"],
  ["users", "form", "handOverButton"],
  ["admin", "user", "handOver"],
  ["admin", "user", "handOverTitle"],
  ["admin", "user", "handOverDesc"],
  ["system", "desc"],
  // "Hand over your role to someone else first." (only a Global Administrator can be refused so).
  ["refusals", "r222"],
] as const;

function dropSuperadmin(node: unknown): void {
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  delete record.superadmin;
  for (const value of Object.values(record)) dropSuperadmin(value);
}

/** What the browser gets: without the server-only areas and, for anybody but the Global Administrator, without the words above. */
export function clientWords(dict: Dictionary, forGlobalAdmin: boolean): ClientDictionary {
  const words = Object.fromEntries(Object.entries(dict).filter(([k]) => !(SERVER_ONLY as readonly string[]).includes(k)));
  if (forGlobalAdmin) return words as unknown as ClientDictionary;
  const copy = structuredClone(words) as Record<string, unknown>;
  dropSuperadmin(copy);
  for (const path of GLOBAL_ADMIN_ONLY) {
    const parent = path.slice(0, -1).reduce<Record<string, unknown> | undefined>((at, key) => at?.[key] as Record<string, unknown> | undefined, copy);
    if (parent) parent[path[path.length - 1]] = "";
  }
  return copy as unknown as ClientDictionary;
}
