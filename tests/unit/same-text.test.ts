import { describe, expect, it } from "vitest";
import { checkMember } from "@/lib/member-input";
import { sameText } from "@/lib/people";

// Prisma compares "the same, whatever its case" with ILIKE: a sign in a name must not stand for other names.
describe("the same name", () => {
  it("keeps the signs of ILIKE as they are typed", () => {
    expect(sameText("50% a_b \\ c").equals).toBe("50\\% a\\_b \\\\ c");
    expect(sameText("Suresh Kumar").equals).toBe("Suresh Kumar");
  });
  it("the Executive's name needs a letter, like every name", () => {
    const rest = { post: "MLA", honorific: "sir", seat: "Chavara", from: "2026-05-20", to: "2031-05-19" };
    expect(checkMember({ ...rest, name: "%" })).toMatchObject({ ok: false, say: "nameMissing", fields: ["name"] });
    expect(checkMember({ ...rest, name: " Suresh  Kumar " })).toMatchObject({ ok: true, value: { name: "Suresh Kumar" } });
  });
});
