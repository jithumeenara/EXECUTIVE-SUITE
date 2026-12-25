import { describe, expect, it } from "vitest";
import { pickWhere, stateOfStop, type Sighting } from "@/lib/where-now";

const now = new Date("2026-12-25T10:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000);
const KL = { state: "KL", parliament: false } as const;
const DL = { state: "DL", parliament: true } as const;
const seen = (h: number, region: Sighting["region"], place = "x"): Sighting => ({ at: ago(h), region, place });

describe("pickWhere", () => {
  it("the latest wins, whatever the order", () => {
    expect(pickWhere([seen(2, DL, "Parliament"), seen(5, KL)], [], now)).toMatchObject({ known: true, last: { place: "Parliament" } });
    expect(pickWhere([seen(5, DL), seen(2, KL, "Kollam")], [], now)).toMatchObject({ known: true, last: { place: "Kollam" } });
    expect(pickWhere([seen(2, DL), seen(2, KL, "said")], [], now)).toMatchObject({ last: { place: "said" } });
  });
  it("nothing, the future and old news are not known", () => {
    expect(pickWhere([], [], now)).toEqual({ known: false, last: null });
    expect(pickWhere([seen(-1, DL)], [], now)).toEqual({ known: false, last: null });
    expect(pickWhere([seen(24, KL)], [], now).known).toBe(true);
    expect(pickWhere([seen(24.1, KL, "Kollam")], [], now)).toMatchObject({ known: false, last: { place: "Kollam" } });
  });
  it("a later place whose state is not known is not answered with an older one", () => {
    expect(pickWhere([seen(9, DL), seen(1, null, "Library")], [], now)).toMatchObject({ known: false, last: { place: "Library" } });
  });
  it("on the way to another state: not known until arrived; inside the same state it stays", () => {
    const s = [seen(3, KL)];
    expect(pickWhere(s, [{ at: ago(1), to: "DL" }], now).known).toBe(false);
    expect(pickWhere(s, [{ at: ago(1), to: null }], now).known).toBe(false);
    expect(pickWhere(s, [{ at: ago(1), to: "KL" }], now).known).toBe(true);
    expect(pickWhere(s, [{ at: ago(4), to: "DL" }], now).known).toBe(true);
  });
});

describe("stateOfStop", () => {
  it.each([
    ["Kochi Airport", "KL"],
    ["Thiruvananthapuram (TRV)", "KL"],
    ["തിരുവനന്തപുരം", "KL"],
    ["Ernakulam Jn", "KL"],
    ["Delhi", "DL"],
    ["New Delhi", "DL"],
    ["Delhi Airport T3", "DL"],
    ["ന്യൂഡൽഹി", "DL"],
    ["ഡൽഹി വിമാനത്താവളം", "DL"],
    ["Hazrat Nizamuddin", "DL"],
    ["Lucknow, Uttar Pradesh", "UP"],
    ["Chennai Central", "TN"],
  ])("%s", (text, state) => expect(stateOfStop(text)).toBe(state));
  it.each(["Delhi Public School, Kochi office", "Town hall", "Delhi Road", "", "constructor"])("not certain: %s", (text) => expect(stateOfStop(text)).toBeNull());
});
