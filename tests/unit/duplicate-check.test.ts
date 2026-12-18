import { describe, expect, it } from "vitest";
import { analyseDay, type PlanProgramme } from "@/lib/conflicts";
import { issueText } from "@/lib/issue-text";
import { slotTone } from "@/lib/quick-add";
import { parseISTDateTime } from "@/lib/time";

// TRV-01.1: the same programme put on the day twice (same name, same place) is shown as one to check.
const at = (hhmm: string) => parseISTDateTime(`2026-12-14T${hhmm}`)!;
const p = (id: string, title: string, start: string, end: string, venueId: string | null, extra: Partial<PlanProgramme> = {}): PlanProgramme => ({
  id,
  title,
  start: at(start),
  officialEnd: at(end),
  expectedEnd: null,
  venueId,
  venueName: venueId,
  status: "CONFIRMED",
  ...extra,
});

const dupes = (ps: PlanProgramme[]) => analyseDay(ps, [], 15).issues.filter((i) => i.kind === "DUPLICATE");

describe("duplicate programmes on one day", () => {
  it("finds the same name at the same place, whatever the case and spaces", () => {
    const found = dupes([p("a", "School  Annual Day", "10:00", "11:00", "v1"), p("b", "school annual day ", "15:00", "16:00", "v1")]);
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe("warning");
    expect(found[0].programmeIds).toEqual(["a", "b"]);
  });

  it("counts a missing place as maybe the same place", () => {
    expect(dupes([p("a", "Press meet", "10:00", "11:00", "v1"), p("b", "Press meet", "12:00", "13:00", null)])).toHaveLength(1);
  });

  it("leaves the same name at two different places alone", () => {
    expect(dupes([p("a", "Inauguration", "10:00", "11:00", "v1"), p("b", "Inauguration", "15:00", "16:00", "v2")])).toHaveLength(0);
  });

  it("leaves different names at the same place alone", () => {
    expect(dupes([p("a", "Meeting", "10:00", "11:00", "v1"), p("b", "Lunch", "11:30", "12:30", "v1")])).toHaveLength(0);
  });

  it("does not count a cancelled or draft one", () => {
    expect(dupes([p("a", "Visit", "10:00", "11:00", "v1"), p("b", "Visit", "12:00", "13:00", "v1", { status: "CANCELLED" })])).toHaveLength(0);
    expect(dupes([p("a", "Visit", "10:00", "11:00", "v1"), p("b", "Visit", "12:00", "13:00", "v1", { status: "DRAFT" })])).toHaveLength(0);
  });

  it("names it once for three copies, with all of them", () => {
    const found = dupes([p("a", "Visit", "09:00", "09:30", "v1"), p("b", "Visit", "12:00", "12:30", "v1"), p("c", "Visit", "17:00", "17:30", "v1")]);
    expect(found).toHaveLength(1);
    expect(found[0].programmeIds).toEqual(["a", "b", "c"]);
  });

  it("is worded in both languages and makes the quick-add answer amber", () => {
    const [issue] = dupes([p("a", "Visit", "10:00", "11:00", "v1"), p("b", "Visit", "15:00", "16:00", "v1")]);
    expect(issueText(issue, "en").title).toContain("“Visit”");
    expect(issueText(issue, "en").detail).toContain("15:00");
    expect(issueText(issue, "ml").title).toContain("“Visit”");
    expect(slotTone([issue], [])).toBe("tight");
  });
});
