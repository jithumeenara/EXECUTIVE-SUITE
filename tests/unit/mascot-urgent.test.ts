import { describe, expect, it } from "vitest";
import { noBar } from "@/components/shell/nav-items";
import { en } from "@/i18n/dictionaries/en";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { mascotView, type MascotFacts, type MascotWho } from "@/lib/mascot";
import { urgentOf } from "@/lib/mascot-urgent";

const now = new Date("2027-01-04T05:00:00Z");
const on = (min: number) => new Date(now.getTime() + min * 60_000);
const next = { title: "Library day", kind: "official", hidden: false, due: on(40), end: on(100) };
const F: MascotFacts = { now, total: 1, after: 0, next, on: false, arrived: false, going: false, pause: null, there: null, late: 0, km: null, leave: null, leg: null, grief: false, tomorrow: null };
const flight = { mode: "flight", from: "Kochi", to: "Delhi", state: "ahead", departsAt: on(90), arrivesAt: on(270), title: null, leaveBy: on(-6), ride: null, driver: null };
const who = { trip: "office", leg: "office" } as const;
const full: MascotWho = { ...who, locale: "en", to: "Anu", sir: "Manoj Sir", one: "Sir", whom: "Sir", forOne: "Sir", drives: false };

describe("what cannot wait", () => {
  it("late to leave: from five minutes, and once more when it is half an hour", () => {
    expect(urgentOf({ ...F, leave: on(5) }, who)).toBeNull();
    expect(urgentOf({ ...F, leave: on(-4) }, who)).toBeNull();
    expect(urgentOf({ ...F, leave: on(-5) }, who)).toMatchObject({ what: "leave", band: 0 });
    expect(urgentOf({ ...F, leave: on(-30) }, who)).toMatchObject({ what: "leave", band: 1 });
  });
  it("late on the road: from ten minutes, not in a break, and never to whoever drives", () => {
    const going = { ...F, going: true, there: on(50) };
    expect(urgentOf({ ...going, late: 9 }, who)).toBeNull();
    expect(urgentOf({ ...going, late: 10 }, who)).toMatchObject({ what: "road" });
    expect(urgentOf({ ...going, late: 10, pause: { until: on(5), name: "Tea" } }, who)).toBeNull();
    expect(urgentOf({ ...going, late: 50, leg: flight }, { trip: "driver", leg: "driver" })).toBeNull();
  });
  it("a flight: once the time to leave for it is over, and not when it is marked, gone or a car", () => {
    expect(urgentOf({ ...F, leg: flight }, who)).toMatchObject({ what: "leg", band: 0 });
    expect(urgentOf({ ...F, leg: { ...flight, leaveBy: on(3) } }, who)).toBeNull();
    expect(urgentOf({ ...F, leg: { ...flight, leaveBy: null } }, who)).toBeNull();
    expect(urgentOf({ ...F, leg: { ...flight, state: "on" } }, who)).toBeNull();
    expect(urgentOf({ ...F, leg: { ...flight, departsAt: on(-1) } }, who)).toBeNull();
    expect(urgentOf({ ...F, leg: { ...flight, mode: "car" } }, who)).toBeNull();
    // They are on the road to it: nothing of it, but another matter is still told.
    expect(urgentOf({ ...F, leg: flight }, who, true)).toBeNull();
    expect(urgentOf({ ...F, leg: flight, leave: on(-9) }, who, true)).toMatchObject({ what: "leave" });
  });
  it("nothing of a programme the reader may not see, and nothing on an ordinary day", () => {
    expect(urgentOf(F, who)).toBeNull();
    expect(urgentOf({ ...F, next: null }, who)).toBeNull();
    expect(urgentOf({ ...F, next: { ...next, hidden: true }, leave: on(-20), going: true, late: 40 }, who)).toBeNull();
  });
  it("it then speaks of that alone", () => {
    const t = en as unknown as Dictionary;
    const say = (f: MascotFacts) => mascotView(urgentOf(f, who)!.facts, full, t);
    expect(say({ ...F, leave: on(-12) })).toMatchObject({ scene: "late", aloud: true });
    const road = say({ ...F, going: true, late: 20, there: on(60) });
    expect([road.scene, road.hurry, road.lines[0]]).toEqual(["drive", true, "Oh no, 20 min late!"]);
    // Late for a flight while in a programme: the flight, and not the meeting.
    const leg = say({ ...F, on: true, arrived: true, leg: flight });
    expect(leg.scene).toBe("bag");
    expect(leg.lines.join(" ")).not.toContain("Library");
    // A funeral: quiet, never aloud.
    expect(say({ ...F, next: { ...next, title: "Condolence visit" }, leave: on(-12) })).toMatchObject({ scene: "calm", aloud: false });
  });
});

it("the bottom bar stands everywhere but on forms and the letter", () => {
  for (const p of ["/", "/calendar/2027-01-04", "/programmes", "/programmes/abc", "/programmes/abc/trip", "/programmes/abc/history", "/tickets/abc", "/fund/work/abc", "/fund/category/abc", "/settings/people/new"]) expect(noBar(p), p).toBe(false);
  for (const p of ["/programmes/new", "/programmes/link", "/programmes/abc/edit", "/programmes/abc/letter", "/fund/work/new", "/fund/work/abc/edit", "/welcome"]) expect(noBar(p), p).toBe(true);
});
