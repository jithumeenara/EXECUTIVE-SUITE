import { describe, expect, it } from "vitest";
import { auditQuery, auditWhere, parseAuditFilter } from "@/lib/audit-filter";

const from = (o: Record<string, string>) => parseAuditFilter((k) => o[k]);

describe("audit filter", () => {
  it("keeps valid values", () => {
    const f = from({ q: " Kollam ", type: "journey", actor: "abc_DEF-1", from: "2026-12-01", to: "2026-12-10" });
    expect(f).toEqual({ q: "Kollam", type: "journey", actor: "abc_DEF-1", from: "2026-12-01", to: "2026-12-10" });
    const w = auditWhere(f);
    expect(w.entityType).toBe("journey");
    expect(w.createdAt?.gte?.toISOString()).toBe("2026-11-30T18:30:00.000Z"); // 1 Dec 00:00 IST
    expect(w.createdAt?.lt?.toISOString()).toBe("2026-12-10T18:30:00.000Z"); // end of 10 Dec IST
    expect(auditQuery(f)).toBe("q=Kollam&type=journey&actor=abc_DEF-1&from=2026-12-01&to=2026-12-10");
  });
  it("drops anything unexpected", () => {
    const f = from({ q: "x".repeat(500), type: "users; drop", actor: "../../etc", from: "2026-13-40", to: "yesterday" });
    expect(f.q).toHaveLength(100);
    expect([f.type, f.actor, f.from, f.to]).toEqual(["", "", "", ""]);
    expect(Object.keys(auditWhere(from({})))).toEqual([]);
  });
});
