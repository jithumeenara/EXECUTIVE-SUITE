import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { titleOf, withTitle } from "@/lib/member-title";

// Owner, 25 Dec 2026: not "Executive" but the post chosen in Settings.
describe("the member's title in place of Executive", () => {
  it("is the chosen post, in both languages; Member before one is chosen", () => {
    expect(titleOf(en, { post: "LS" })).toBe("Member of Parliament");
    expect(titleOf(ml, { post: "MLA" })).toBe(ml.member.titles.assembly);
    expect(titleOf(en, null)).toBe("Member");
    const t = withTitle(en, { post: "MLA" });
    for (const x of [t.me.executive, t.profile.executive, t.logins.labels.executive, t.alertsPage.audiences.executive]) expect(x).toBe("Member of Legislative Assembly");
  });
  it("Executive is only in the app's own name", () => {
    for (const t of [en, ml]) expect(JSON.stringify(t).replaceAll("Executive Suite", "").replace(/"executive\w*":/g, "")).not.toMatch(/Executive|എക്സിക്യൂട്ടീവ/);
  });
});
