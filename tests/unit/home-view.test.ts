import { describe, expect, it } from "vitest";
import { dayPart, homeHref, homeTab, readHomeView } from "@/lib/home-view";

describe("what the app opens with", () => {
  it("is the dashboard unless Today was chosen", () => {
    expect(readHomeView("today")).toBe("today");
    for (const v of ["dashboard", "", null, undefined, 3, "admin"]) expect(readHomeView(v)).toBe("dashboard");
    expect(homeTab(undefined, "dashboard")).toBe("dashboard");
    expect(homeTab(undefined, "today")).toBe("day");
  });
  it("an address wins over the choice, and only a known tab", () => {
    expect(homeTab("answers", "dashboard")).toBe("answers");
    expect(homeTab("dashboard", "today")).toBe("dashboard");
    expect(homeTab("x", "today")).toBe("day");
    expect(homeTab(["day"], "dashboard")).toBe("dashboard");
  });
  it("the first tab has the plain address, and every address leads back to its tab", () => {
    for (const view of ["dashboard", "today"] as const)
      for (const tab of ["dashboard", "day", "answers"] as const) {
        const href = homeHref(tab, view);
        expect(homeTab(new URL(href, "http://x").searchParams.get("tab") ?? undefined, view)).toBe(tab);
      }
    expect(homeHref("day", "today")).toBe("/");
    expect(homeHref("dashboard", "dashboard")).toBe("/");
  });
  it("the parts of a day meet without a gap", () => {
    expect([0, 4, 5, 11, 12, 15, 16, 18, 19, 23].map(dayPart)).toEqual(["night", "night", "morning", "morning", "noon", "noon", "evening", "evening", "night", "night"]);
  });
});
