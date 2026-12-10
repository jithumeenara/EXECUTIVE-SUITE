// Audit log search: turns query parameters into a safe database filter.
// Every value is checked; anything unexpected is ignored rather than passed on.
import { addDaysKey, istDayRange, parseDateKey } from "./time";

export const AUDIT_TYPES = ["programme", "journey", "task", "venue", "advance", "expense", "executive", "user", "setting", "audit"] as const;

export interface AuditFilter {
  q: string;
  type: string;
  actor: string;
  from: string;
  to: string;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

export function parseAuditFilter(get: (k: string) => unknown): AuditFilter {
  const q = str(get("q")).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 100);
  const type = (AUDIT_TYPES as readonly string[]).includes(str(get("type"))) ? str(get("type")) : "";
  const actor = /^[A-Za-z0-9_-]{1,100}$/.test(str(get("actor"))) ? str(get("actor")) : "";
  const from = parseDateKey(str(get("from"))) ? str(get("from")) : "";
  const to = parseDateKey(str(get("to"))) ? str(get("to")) : "";
  return { q, type, actor, from, to };
}

export function auditWhere(f: AuditFilter) {
  const createdAt = {
    ...(f.from ? { gte: istDayRange(f.from).start } : {}),
    ...(f.to ? { lt: istDayRange(addDaysKey(f.to, 1)).start } : {}),
  };
  return {
    ...(f.type ? { entityType: f.type } : {}),
    ...(f.actor ? { actorId: f.actor } : {}),
    ...(f.q ? { OR: [{ summary: { contains: f.q, mode: "insensitive" as const } }, { action: { contains: f.q, mode: "insensitive" as const } }] } : {}),
    ...(f.from || f.to ? { createdAt } : {}),
  };
}

export function auditQuery(f: AuditFilter): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return p.toString();
}
