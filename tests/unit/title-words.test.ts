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
  // Owner, 30 Dec 2026: where the member is added and looked after, in Settings, the word is Executive ("Add Executive").
  const SETTINGS = /^(app\.settingsNote|more\.settingsNote|settings\.(member|memberRow)|member\.(title|add)|setup\.(lead|steps\.0)|people\.(ownStaff|isMember|officeLeaderHint)|logins\.memberUse|refusals\.(memberFirst|memberLoginThere|leaderMember|executiveTaken)|profile\.noMember|reports\.noTerm)$/;
  const found = (o: object, path = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? (/Executive|എക്സിക്യൂട്ടീവ/.test(v.replaceAll("Executive Suite", "")) ? [path + k] : []) : found(v as object, `${path}${k}.`)));
  it("Executive is only in the app's own name, and in Settings where they are added", () => {
    for (const t of [en, ml]) expect(found(t).filter((k) => !SETTINGS.test(k))).toEqual([]);
  });
});
