import { describe, expect, it } from "vitest";
import { changeText, dateTimeText, slotText } from "@/lib/slot-text";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";

const slot = { officialStart: new Date("2026-12-11T06:00:00Z"), officialEnd: new Date("2026-12-11T07:30:00Z") }; // 11:30–13:00 IST
const later = { officialStart: new Date("2026-12-11T09:00:00Z"), officialEnd: new Date("2026-12-11T10:00:00Z") }; // 14:30–15:30 IST

describe("alert words in each language", () => {
  it("keeps the English slot as the alerts always wrote it", () => {
    expect(slotText(slot, "en")).toBe("Fri, 11 Dec, 11:30–13:00 (1 h 30 min)");
  });

  it("writes the slot in Malayalam with Malayalam lengths", () => {
    const s = slotText(slot, "ml");
    expect(s).toContain("11:30–13:00");
    expect(s).toContain("1 മണിക്കൂർ 30 മിനിറ്റ്");
    expect(s).not.toMatch(/Fri|Dec| h /);
  });

  it("describes a move of time and venue, and a removed venue", () => {
    const c = { slots: [slot, later] as [typeof slot, typeof slot], venues: [null, { name: null }] as [null, { name: null }] };
    expect(changeText(c, en.messages.schedule, "en")).toBe("from Fri, 11 Dec, 11:30–13:00 (1 h 30 min) to Fri, 11 Dec, 14:30–15:30 (1 h), venue no venue → a removed venue");
    const m = changeText(c, ml.messages.schedule, "ml");
    expect(m).toContain("14:30–15:30");
    expect(m).toContain(ml.messages.schedule.noVenue);
    expect(m).toContain(ml.messages.schedule.goneVenue);
  });

  it("leaves out what did not change", () => {
    expect(changeText({ venues: [{ name: "A" }, { name: "B" }] }, en.messages.schedule, "en")).toBe("venue A → B");
    expect(changeText({}, en.messages.schedule, "en")).toBe("");
  });

  it("gives a date and time in both languages", () => {
    expect(dateTimeText(slot.officialStart, "en")).toContain("11:30");
    expect(dateTimeText(slot.officialStart, "ml")).toContain("11:30");
  });
});
