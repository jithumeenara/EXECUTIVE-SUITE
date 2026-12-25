import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { historyLines } from "@/lib/history-lines";

const one = (action: string, before: unknown, after: unknown) => historyLines({ action, before, after }, en);

describe("one entry of the history", () => {
  it("says the old and the new value, in the reader's words", () => {
    expect(one("programme.update", { date: "2027-01-03", kind: "official", place: null }, { date: "2027-01-04", kind: "wedding", place: "Kochi" })).toEqual({
      title: "Programme changed",
      lines: ["Date: 03/01/2027 → 04/01/2027", "Type: Official → Wedding", "Place: – → Kochi"],
    });
    expect(historyLines({ action: "programme.status", before: { status: "planned" }, after: { status: "attended" } }, ml).lines).toEqual(["നില: നടക്കാനുള്ളത് → പങ്കെടുത്തു"]);
  });
  it("a description or a phone number is only named", () => {
    expect(one("programme.update", { description: "…" }, { description: "…", phone: "changed" }).lines).toEqual(["Description", "Phone number"]);
  });
  it("never shows ids or fields it does not know", () => {
    const id = "0190a0a0-0000-7000-8000-000000000001";
    const r = one("trip.save", { driverId: null, people: [], own: 1 }, { driverId: id, vehicleId: null, people: [id], secret: "x", ownKm: 12 });
    expect(r.lines).toEqual(["Driver", "Going along", "Kilometres: 12"]);
    expect(JSON.stringify(r)).not.toContain(id);
  });
  it("something new lists what was filled in, something removed what it was", () => {
    expect(one("programme.create", null, { title: "A", reach: null }).lines).toEqual(["Name: A"]);
    expect(one("trip.leg.remove", { mode: "train", from: "Kochi", departsAt: "2027-01-03T04:30:00.000Z" }, null).lines.slice(0, 2)).toEqual(["By: Train", "From: Kochi"]);
  });
  it("an action or an entry it does not know is still shown", () => {
    expect(one("constructor", "x", [1])).toEqual({ title: "Changed", lines: [] });
  });
  it("both languages name the same actions and fields", () => {
    expect(Object.keys(ml.itemHistory.actions)).toEqual(Object.keys(en.itemHistory.actions));
    expect(Object.keys(ml.itemHistory.fields)).toEqual(Object.keys(en.itemHistory.fields));
  });
});
