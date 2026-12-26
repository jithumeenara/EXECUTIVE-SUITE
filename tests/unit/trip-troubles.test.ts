import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ticketLines, tripTroubles, troubleText } from "@/lib/trip-troubles";

const d = (k: string) => new Date(`${k}T00:00:00Z`);

describe("what to look at before a trip", () => {
  it("says who is switched off, and a licence or a paper over by that day", () => {
    const found = tripTroubles("2027-01-10", {
      driver: { name: "Ravi", active: false, licenceUntil: d("2027-01-09") },
      vehicle: { name: "Innova", active: true, papers: [{ kind: "insurance", label: "", validUntil: d("2026-12-31") }, { kind: "other", label: "Permit", validUntil: d("2027-01-10") }, { kind: "tax", label: "", validUntil: null }] },
      people: [{ name: "Anu", active: true }],
    });
    expect(found.map((x) => troubleText(en, x))).toEqual(["Ravi is switched off. Choose another.", "The driving licence of Ravi is over since 09/01/2027.", "Innova: Insurance is over since 31/12/2026."]);
  });
  it("is quiet when all is well, on the last valid day too", () => {
    expect(tripTroubles("2027-01-10", { driver: { name: "Ravi", active: true, licenceUntil: d("2027-01-10") }, vehicle: null, people: [] })).toEqual([]);
  });
  it("names the tickets in IST, not the cars", () => {
    const legs = [{ mode: "car", carrier: null, fromText: "Kollam", toText: "Kochi", departsAt: d("2027-01-10") }, { mode: "flight", carrier: "6E 2131", fromText: "Kochi", toText: "Delhi", departsAt: new Date("2027-01-10T00:30:00Z") }];
    expect(ticketLines(legs, en)).toEqual(["Flight 6E 2131, Kochi – Delhi, 10/01/2027 06:00"]);
  });
});
