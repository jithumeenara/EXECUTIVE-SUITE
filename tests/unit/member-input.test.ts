import { describe, expect, it } from "vitest";
import { checkMember } from "@/lib/member-input";

const good = { name: " Anil Kumar ", post: "MLA", honorific: "sir", designation: "", seat: "Kollam", from: "2026-05-24", to: "2031-05-23" };

describe("checkMember", () => {
  it("takes a good form and trims it", () => {
    expect(checkMember(good)).toEqual({ ok: true, value: { name: "Anil Kumar", post: "MLA", honorific: "sir", designation: null, seat: "Kollam", from: "2026-05-24", to: "2031-05-23" } });
  });
  it("wants a name", () => {
    expect(checkMember({ ...good, name: "  " })).toEqual({ ok: false, say: "nameMissing", fields: ["name"] });
  });
  it("wants a known post", () => {
    expect(checkMember({ ...good, post: "PA" })).toMatchObject({ ok: false, fields: ["post"] });
  });
  it("wants how messages address the member: sir or madam (DECISIONS 11)", () => {
    expect(checkMember({ ...good, honorific: "madam" })).toMatchObject({ ok: true, value: { honorific: "madam" } });
    expect(checkMember({ ...good, honorific: "" })).toEqual({ ok: false, say: "invalid", fields: ["honorific"] });
    expect(checkMember({ ...good, honorific: "lord" })).toEqual({ ok: false, say: "invalid", fields: ["honorific"] });
    const none: Record<string, unknown> = { ...good };
    delete none.honorific;
    expect(checkMember(none)).toEqual({ ok: false, say: "invalid", fields: ["honorific"] });
  });
  it("wants a constituency, or the state for a Rajya Sabha MP", () => {
    expect(checkMember({ ...good, seat: "" })).toEqual({ ok: false, say: "seatMissing", fields: ["seat"] });
    expect(checkMember({ ...good, post: "RS", seat: "Kerala", to: "2032-05-23" })).toMatchObject({ ok: true });
  });
  it("wants both dates, real ones, the end after the start", () => {
    expect(checkMember({ ...good, to: "" })).toEqual({ ok: false, say: "datesMissing", fields: ["to"] });
    expect(checkMember({ ...good, from: "2026-02-30" })).toEqual({ ok: false, say: "datesMissing", fields: ["from"] });
    expect(checkMember({ ...good, to: "2026-05-24" })).toEqual({ ok: false, say: "datesOrder", fields: ["to"] });
  });
  it("refuses a term longer than 7 years", () => {
    expect(checkMember({ ...good, to: "2033-05-24" })).toEqual({ ok: false, say: "termTooLong", fields: ["to"] });
    expect(checkMember({ ...good, to: "2033-05-23" })).toMatchObject({ ok: true });
  });
  it("keeps the designation and cuts very long text", () => {
    const r = checkMember({ ...good, designation: " Minister ", name: "x".repeat(300) });
    expect(r).toMatchObject({ ok: true, value: { designation: "Minister" } });
    if (r.ok) expect(r.value.name.length).toBe(120);
  });
  it("is not fooled by something that is not text", () => {
    expect(checkMember({ ...good, name: 5 as never })).toMatchObject({ ok: false, say: "nameMissing" });
  });
});
