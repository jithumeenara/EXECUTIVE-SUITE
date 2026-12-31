import { describe, expect, it } from "vitest";
import { mascotArt } from "@/components/mascot/art";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clientWords } from "@/lib/client-words";
import { isSolemn, legToTell, mascotView, ROLES, SCENES, type MascotFacts, type MascotRole, type MascotWho } from "@/lib/mascot";
import { parseISTDateTime } from "@/lib/time";

const at = (hm: string, day = "2026-12-30") => parseISTDateTime(`${day}T${hm}`)!;
const next = (kind = "official", title = "Library day", hm = "10:30") => ({ title, kind, hidden: false, due: at(hm), end: new Date(at(hm).getTime() + 3_600_000) });
const base: MascotFacts = { now: at("09:00"), total: 3, after: 2, next: next(), on: false, arrived: false, going: false, pause: null, there: null, late: 0, km: null, leave: at("09:45"), leg: null, grief: false, tomorrow: null };
const E = en as unknown as Dictionary;
const M = ml as unknown as Dictionary;
const as = (role: MascotRole, t = E, leg = role): MascotWho =>
  t === M
    ? { trip: role, leg, to: role === "member" ? "സാർ" : "ചിത്തു", sir: "മനോജ് സാർ", one: "സാർ", whom: "സാറിനെ", forOne: "സാറിന്", drives: role === "standby" }
    : { trip: role, leg, to: role === "member" ? "Sir" : "Chithu", sir: "Manoj Sir", one: "Sir", whom: "Sir", forOne: "Sir", drives: role === "standby" };
const see = (f: Partial<MascotFacts>, role: MascotRole = "member", t = E) => mascotView({ ...base, ...f }, as(role, t), t);
const leg = (state: string, mode = "flight", from = "12:00", to = "15:00", x: Partial<NonNullable<MascotFacts["leg"]>> = {}) => ({ mode, from: "Kochi", to: "Delhi", state, departsAt: at(from), arrivesAt: at(to), title: null, leaveBy: null, ride: null, driver: null, ...x });

/** Every state it can be in. */
const STATES: Record<string, Partial<MascotFacts>> = {
  soon: {},
  late: { now: at("09:57") },
  way: { now: at("09:58"), leave: null, going: true, there: at("10:22"), km: 18 },
  wayLate: { now: at("10:10"), leave: null, going: true, there: at("10:50"), late: 20 },
  pause: { leave: null, going: true, pause: { until: at("09:30"), name: "Tea" } },
  on: { now: at("10:45"), on: true, leave: null },
  there: { now: at("10:45"), on: true, arrived: true, leave: null },
  bag: { leg: leg("ahead", "train", "10:00", "15:00", { leaveBy: at("09:20"), ride: "none", title: "Library day" }), leave: null },
  aboard: { leg: leg("on", "flight", "09:30"), leave: null },
  flying: { now: at("12:30"), leg: leg("flying", "flight", "12:00", "15:00", { ride: "ready", driver: "Raju" }), leave: null },
  unsaid: { now: at("12:30"), leg: leg("unsaid"), leave: null },
  due: { now: at("15:30"), leg: leg("due"), leave: null },
  free: { next: null, leave: null, total: 0 },
  over: { next: null, leave: null, now: at("17:00") },
  night: { next: null, leave: null, now: at("22:30") },
  gap: { next: next("official", "Library day", "15:00"), leave: at("14:00"), now: at("11:30") },
};

describe("what the mascot does", () => {
  it("waits in the office, and says when to leave for what", () => {
    const v = see({});
    expect(v.scene).toBe("office");
    expect(v.lines[0]).toMatch(/morning, Sir!$/);
    expect(v.lines.slice(1)).toEqual(["3 programmes today.", "We leave at 9:45 AM for “Library day”."]);
    // Read again when it is time to leave.
    expect(v.wait).toBe(45 * 60_000);
    expect(see({ arrived: true, leave: null }).lines.slice(1)).toEqual(["3 programmes today.", "Next: “Library day”"]);
  });

  it("is late once the time to leave is over and nobody left, and is read again each minute", () => {
    const v = see({ now: at("09:57") });
    expect(v.scene).toBe("late");
    expect(v.lines).toEqual(["Sir, we were to leave at 9:45 AM. What time is it now?", "Oh no! 12 min late!", "Quick, Sir: “Library day” is waiting!"]);
    expect(v.wait).toBe(60_000);
    // To the minute: the time itself is not late yet by the clock, but it is time.
    expect(see({ now: at("09:45") }).lines[1]).toContain("1 min");
    expect(see({ now: at("11:45"), next: next("official", "x", "14:00") }).lines[1]).toContain("2 hr late");
  });

  it("drives once they left; late, it says so and tells nobody to go faster", () => {
    const v = see(STATES.way);
    expect([v.scene, v.hurry, v.km]).toEqual(["drive", false, 18]);
    expect(v.lines).toEqual(["On the way to “Library day”.", "18 km to go. There at 10:22 AM.", "Right on time!"]);
    const late = see(STATES.wayLate);
    expect([late.scene, late.hurry, late.lines.at(-1)]).toEqual(["drive", true, "Oh no, 20 min late!"]);
    // Where they are is not known: nothing is said of the time.
    expect(see({ going: true, leave: null }).lines).toEqual(["On the way to “Library day”."]);
  });

  it("has tea in a break", () => {
    const v = see({ now: at("16:05"), going: true, pause: { until: at("16:20"), name: "Tea break" } });
    expect([v.scene, v.wait]).toEqual(["tea", 15 * 60_000]);
    expect(v.lines).toEqual(["Tea break. Aah!", "On again at 4:20 PM.", "Then “Library day”."]);
  });

  it("is where the kind of programme is; what it is like there only once they are marked as there", () => {
    const on = STATES.there;
    const scenes = Object.fromEntries(["official", "custom", "parliament", "assembly", "wedding", "function", "birthday", "private"].map((k) => [k, see({ ...on, next: next(k) }).scene]));
    expect(scenes).toEqual({ official: "conf", custom: "conf", parliament: "house", assembly: "house", wedding: "party", function: "party", birthday: "birthday", private: "office" });
    expect(see({ ...on, next: next("birthday") }).lines).toEqual(["Happy birthday!", "On now: “Library day”", "2 more after this."]);
    expect(see({ ...on, arrived: false }).lines[0]).toBe("On now: “Library day”");
  });

  it("never jokes, hurries or rejoices at a death, whoever reads it", () => {
    for (const title of ["Condolence visit", "Funeral of a friend", "അനുശോചന യോഗം", "മൃതദേഹത്തിൽ റീത്ത് സമർപ്പണം", "രക്തസാക്ഷി ദിനാചരണം", "ശവസംസ്\u200cകാരം", "സംസ്കാരം: കെ. രാമൻ", "ചരമവാർഷികം", "സഞ്ചയനം", "ഖബറടക്കം", "Last rites", "Remembrance of a friend"]) {
      expect(isSolemn(title), title).toBe(true);
      for (const role of ROLES)
        for (const t of [E, M])
          for (const [name, f] of Object.entries(STATES).filter(([, f]) => f.next !== null)) {
            const v = see({ ...f, grief: true, next: { ...(f.next ?? next("function")), title } }, role, t);
            expect([v.scene, v.taps, v.hurry], `${title} ${role} ${name}`).toEqual(["calm", [], false]);
            expect(v.lines.join(" "), `${role} ${name}`).not.toMatch(/!/);
          }
    }
    for (const title of ["School building", "പുസ്തക പ്രകാശനം", "Wedding", "അന്ത്യോദയ കാർഡ് വിതരണം", "Inauguration of the Memorial Stadium", "സാംസ്കാരിക സമ്മേളനം"]) expect(isSolemn(title), title).toBe(false);
  });

  it("makes no jokes for the rest of a day with a funeral", () => {
    const v = see({ ...STATES.over, grief: true });
    expect(v.taps).toEqual([]);
    expect(v.lines.slice(1)).toEqual(["All 3 programmes of today are over.", "Nothing for tomorrow yet."]);
    for (const s of ["flying", "aboard", "bag"] as const) expect(see({ ...STATES[s]!, next: null, grief: true }).lines.join(" "), s).not.toMatch(/!/);
    // Nor on the eve of one.
    const eve = see({ ...STATES.over, tomorrow: { start: "10:00", hidden: false, kind: "function", title: "Funeral of a friend" } });
    expect(eve.taps).toEqual([]);
    expect(eve.lines).toHaveLength(3);
  });

  it("says nothing of a private programme to somebody who may not see it", () => {
    const hidden = { ...next("private", "SECRET"), hidden: true };
    for (const role of ROLES)
      for (const f of [{}, { now: at("10:00") }, { on: true, arrived: true }, STATES.gap] as Partial<MascotFacts>[]) {
        const v = see({ ...f, next: hidden, leave: null }, role);
        expect(v.scene).toBe("office");
        expect(JSON.stringify(v)).not.toContain("SECRET");
        expect(v.lines.join(" ")).not.toMatch(/Free until|undefined/);
      }
    expect(see({ next: null, tomorrow: { start: "09:30", hidden: true, kind: "private", title: "SECRET" } }).lines.join()).not.toContain("SECRET");
  });

  it("flies only when that was marked, never by the clock", () => {
    expect(see({ now: at("12:30"), leg: leg("flying"), leave: null }).lines).toEqual(["Above the clouds!", "Kochi → Delhi", "In Delhi at 3:00 PM."]);
    expect(see({ now: at("12:30"), leg: leg("flying", "train"), leave: null }).scene).toBe("train");
    const unsaid = see(STATES.unsaid);
    expect([unsaid.scene, unsaid.lines]).toEqual(["bag", ["Kochi → Delhi: it was to leave at 12:00 PM.", "Please mark it in the app."]]);
    const due = see(STATES.due);
    expect([due.scene, due.taps, due.lines[0]]).toEqual(["bag", [], "We should be in Delhi by now."]);
    // Nor does a flight nobody marked hide that it is time to leave.
    expect(see({ now: at("15:30"), leg: leg("due"), next: next("official", "x", "16:00"), leave: at("15:20") }).scene).toBe("late");
    // They are at the programme already: the flight nobody marked is not in the way.
    expect(see({ now: at("15:30"), leg: leg("due"), leave: null, on: true }).scene).toBe("conf");
  });

  it("speaks of the flight they are on, not of an older one nobody marked", () => {
    const [home, there] = [{ id: "home", state: "ahead", departsAt: at("18:00") }, { id: "there", state: "due", departsAt: at("06:00") }];
    expect(legToTell([there, home])?.id).toBe("home");
    expect(legToTell([there, home, { id: "now", state: "flying", departsAt: at("12:00") }])?.id).toBe("now");
    expect(legToTell([there])?.id).toBe("there");
    expect(legToTell([{ id: "a", state: "ahead", departsAt: at("20:00") }, home])?.id).toBe("home");
    expect(legToTell([])).toBeUndefined();
  });

  it("packs the bag from three hours before the flight, with where from, where to and for what", () => {
    const f = { leg: leg("ahead", "flight", "12:00", "15:00", { title: "Review in Delhi", leaveBy: at("10:00") }), leave: null, next: null };
    expect(see({ ...f, now: at("08:59") }).scene).toBe("office");
    expect(see({ ...f, now: at("08:59") }).wait).toBe(60_000);
    expect(see({ ...f, now: at("09:00") }).lines).toEqual(["Flight at 12:00 PM, Sir!", "Kochi → Delhi", "For “Review in Delhi”.", "Leave for the airport at 10:00 AM.", "Only 3 hr left. Is the ticket in the bag?"]);
    // A long road to the airport: the bag is out an hour before it.
    const far = { ...f, leg: leg("ahead", "flight", "14:00", "17:00", { leaveBy: at("10:30") }) };
    expect([see({ ...far, now: at("09:29") }).scene, see({ ...far, now: at("09:30") }).scene]).toEqual(["office", "bag"]);
    // Until then nobody is told to rest, nor that the day is free.
    for (const role of ROLES) for (const x of [{ now: at("07:30") }, { now: at("08:59"), next: next("official", "Review", "21:00"), leave: at("20:00") }]) {
      const said = see({ ...far, ...x }, role).lines.join(" ");
      expect(said, role).toContain("Kochi → Delhi");
      expect(said, role).not.toMatch(/rest|No programme|Free until|No road/);
    }
    // One of the early morning is told the evening before.
    expect(see({ ...f, now: at("21:30"), leg: { ...leg("ahead"), departsAt: at("05:00", "2026-12-31"), arrivesAt: at("08:00", "2026-12-31") } }).lines.join(" ")).toMatch(/Flight at 5:00 AM.*Kochi → Delhi/);
    // That time is over: it is not said any more.
    expect(see({ ...f, now: at("10:01") }).lines.join()).not.toContain("airport");
  });

  it("sleeps at night when nothing is left, and says what tomorrow brings", () => {
    const over = { next: null, leave: null, total: 4, after: 0, tomorrow: { start: "09:30", hidden: false, kind: "official", title: "Review" } };
    expect(see({ ...over, now: at("20:59") }).scene).toBe("office");
    expect(see({ ...over, now: at("22:50") }).lines).toEqual(["All 4 programmes of today are over.", "Tomorrow at 9:30 AM: “Review”", "Good night, Sir!"]);
    // After midnight a new day has begun: nothing is said to be over.
    expect(see({ ...over, now: at("00:30") }).lines).toEqual(["Good night, Sir!"]);
    // Something is still left at night: awake.
    expect(see({ now: at("21:30"), next: next("official", "Late one", "22:30"), leave: at("22:00") }).scene).toBe("office");
  });

  it("speaks of a crowd only at a meeting of many", () => {
    expect(see({ ...STATES.there, next: next("official", "District conference") }).lines[0]).toBe("Comrades! What a crowd!");
    expect(see({ ...STATES.there, next: next("official", "Visit to a patient") }).lines[0]).toBe("On now: “Visit to a patient”");
  });

  it("says nothing aloud by itself while they are somewhere, and nothing of a private one", () => {
    expect(see({}).aloud).toBe(true);
    expect(see({ on: true, arrived: true }).aloud).toBe(false);
    expect(see({ next: next("private", "Doctor") }).aloud).toBe(false);
    expect(see({ tomorrow: { start: "09:30", hidden: false, kind: "private", title: "Doctor" } }).aloud).toBe(false);
  });

  it("is read again at the end of the one on now, and at midnight", () => {
    expect(see({ now: at("11:10"), on: true, leave: null }).wait).toBe(20 * 60_000);
    // At the latest at the next full hour; every ten minutes on the road.
    expect(see({ now: at("10:45"), on: true, leave: null }).wait).toBe(15 * 60_000);
    expect(see(STATES.way!).wait).toBeLessThanOrEqual(10 * 60_000);
    expect(see({ now: at("23:00"), next: null, leave: null }).wait).toBe(3_600_000);
  });

  it("keeps a long title short", () => {
    for (const x of see({ next: next("official", "x".repeat(300)) }).lines) expect(x.length).toBeLessThan(100);
  });
});

describe("free time (owner, 30 Dec 2026)", () => {
  const day = (hm: string, role: MascotRole = "member", t = E) => see({ ...STATES.free, now: at(hm) }, role, t);
  it("wishes, asks after the meal of that hour, says to rest and jokes", () => {
    const v = day("12:20", "member", M);
    expect(v.lines[1]).toBe("ഇന്ന് പരിപാടികളൊന്നുമില്ല. സമാധാനം!");
    expect(v.lines[3]).toBe("ഉച്ചയായി. ചോറ് കഴിക്കാൻ പോകണ്ടേ, സാർ?");
    expect(v.lines[0]).toMatch(/സാർ!$/);
    expect(day("08:00", "member", M).lines[0]).toMatch(/^(സുപ്രഭാതം|ഗുഡ് മോർണിംഗ്), സാർ!$/);
    expect(day("08:00").lines[3]).toBe("Had breakfast, Sir?");
    expect(day("14:30").lines[3]).toBe("Had your lunch, Sir?");
    expect(day("16:30").lines[3]).toContain("tea");
    expect(day("20:00").lines[3]).toBe("Had your dinner, Sir?");
    // Between the meals nobody is asked.
    expect(day("11:00").lines.join(" ")).not.toMatch(/breakfast|lunch/);
  });
  it("has another joke every hour, and comes back for it", () => {
    const jokes = E.mascotSay.jokes as readonly string[];
    const told = [10, 11, 12, 13].map((h) => day(`${h}:10`).lines.find((x) => jokes.includes(x)));
    expect(new Set(told).size).toBe(4);
    expect(day("10:10").wait).toBe(50 * 60_000);
    // A tap tells others than the one in the bubble.
    const v = day("10:10");
    for (const x of v.taps) expect(v.lines).not.toContain(x);
    expect(v.taps).toHaveLength(3);
  });
  it("speaks to each of their own rest", () => {
    expect(day("11:00", "standby").lines[2]).toMatch(/car|road|horn/);
    expect(day("11:00", "office", M).lines.join(" ")).toMatch(/ചിത്തു/);
  });
  it("tells of the free time before the next one, but not within two hours of leaving", () => {
    expect(see(STATES.gap).lines).toContain("Free until then. A little rest, Sir.");
    expect(see({ ...STATES.gap, now: at("12:01") }).lines.join()).not.toContain("Free until");
  });
});

describe("it knows who reads it (owner, 30 Dec 2026)", () => {
  const last = (state: keyof typeof STATES, role: MascotRole, t = E) => see(STATES[state]!, role, t).lines.at(-1);
  it("late to leave: the member is asked to come, everybody else hears about them and what to do", () => {
    const line = "മനോജ് സാർ ഇറങ്ങാൻ 12 മിനിറ്റ് വൈകുന്നു!";
    for (const role of ROLES.filter((r) => r !== "member")) {
      const v = see(STATES.late!, role, M);
      expect(v.scene).toBe("late");
      expect(v.lines).toHaveLength(3);
      expect(v.lines[0]).toBe(`ഹലോ ചിത്തു! ${line}`);
      expect(v.lines[1]).toBe("“Library day” പരിപാടിക്ക് 9:45 AM-ന് ഇറങ്ങേണ്ടതായിരുന്നു.");
      expect(v.taps).toEqual(["ഇറങ്ങിയെങ്കിൽ “പുറപ്പെട്ടു” എന്ന് മാർക്ക് ചെയ്യൂ."]);
    }
    expect(last("late", "office", M)).toBe("സാറിനെ വിളിച്ച് ഓർമ്മിപ്പിക്കൂ.");
    expect(last("late", "leader", M)).toBe("സാറിനെ വിളിച്ച് ഓർമ്മിപ്പിക്കൂ.");
    expect(last("late", "driver", M)).toContain("വണ്ടി മുന്നിലേക്ക്");
    expect(last("late", "along", M)).toContain("വേഗം ഇറങ്ങാം");
    expect(last("late", "there", M)).toContain("അവിടെ അറിയിക്കൂ");
    expect(see(STATES.late!, "member", M).lines.join(" ")).not.toContain("മനോജ്");
  });
  it("whoever drives is neither hurried nor played with", () => {
    for (const s of ["way", "wayLate"] as const) {
      const v = see(STATES[s]!, "driver");
      expect([v.lines[0], v.hurry, v.taps, v.aloud]).toEqual(["Eyes on the road, not on the phone.", false, [], false]);
    }
    expect(last("wayLate", "driver")).toBe("20 min late. No matter, drive safely.");
  });
  it("whoever goes along marks, and tells the organisers when late", () => {
    expect(last("way", "along")).toBe("Once there, mark “Arrived”.");
    expect(last("wayLate", "along")).toBe("Call the organisers and tell them.");
    expect(see(STATES.there!, "along").lines).toContain("When you leave, mark “Left”.");
    expect(see(STATES.on!, "along").lines).toContain("Are you there? Mark “Arrived”.");
    expect(see(STATES.flying!, "along").lines.at(-1)).toBe("Once there, mark it in the app.");
  });
  it("the office hears where they are; in the House a message is better than a call", () => {
    expect(see(STATES.way!, "office").lines[0]).toBe("Manoj Sir is on the way to “Library day”.");
    expect(see(STATES.there!, "leader").lines[0]).toBe("Manoj Sir is at “Library day” now.");
    const house = { ...STATES.there!, next: next("parliament", "Parliament") };
    expect(see(house, "office").lines).toContain("Sir is in the House. A message is better than a call.");
    expect(see(house, "there").lines).toContain("Have the car ready when the House is over.");
  });
  it("a flight: each one's own part, and the right places", () => {
    expect(see(STATES.flying!, "office").lines).toEqual(["Manoj Sir is on the flight.", "Kochi → Delhi", "Sir reaches Delhi at 3:00 PM.", "Delhi: the car is arranged, driver Raju."]);
    expect(see(STATES.flying!, "fetch").lines.at(-1)).toBe("You fetch Sir in Delhi. Be there before 3:00 PM.");
    expect(see(STATES.bag!, "there").lines.at(-1)).toBe("Delhi: is the car ready? Please check.");
    expect(see(STATES.bag!, "leader").lines.at(-1)).toBe("Delhi: no car arranged yet.");
    expect(see({ ...STATES.bag!, leg: { ...STATES.bag!.leg!, ride: "asked" } }, "office").lines.at(-1)).toContain("asked for");
    expect(see(STATES.bag!, "driver").lines.slice(-2)).toEqual(["Leave for the station at 9:20 AM.", "Have the car ready a little before."]);
  });
  it("always has something to say, in both languages, with every {place} filled", () => {
    for (const t of [E, M])
      for (const role of ROLES)
        for (const [name, f] of Object.entries(STATES)) {
          const v = see(f, role, t);
          expect(v.lines.length, `${role} ${name}`).toBeGreaterThan(0);
          expect(v.lines.length, `${role} ${name}`).toBeLessThanOrEqual(6);
          expect([...v.lines, ...v.taps].join(" "), `${role} ${name}`).not.toMatch(/\{|\}|undefined|NaN|null/);
          // "Sir" is for the member; nobody else is called so.
          if (role !== "member") expect(v.lines.join(" "), `${role} ${name}`).not.toMatch(/, (Sir|സാർ)[!.?]/);
        }
  });
});

describe("the drawing", () => {
  it("is there for every scene, whole, with no name that could clash with the page's own", () => {
    for (const scene of SCENES)
      for (const dark of [true, false]) {
        const svg = mascotArt(scene, { dark, hurry: dark, km: 18.4 });
        expect(svg, scene).not.toMatch(/undefined|NaN|\[object|null/);
        expect((svg.match(/<g[\s>]/g) ?? []).length, scene).toBe((svg.match(/<\/g>/g) ?? []).length);
        for (const [, id] of svg.matchAll(/\bid="([^"]+)"/g)) expect(id).toMatch(/^cb-/);
        for (const [, c] of svg.matchAll(/\bclass="([^"]+)"/g)) for (const x of c.split(" ")) expect(x, scene).toMatch(/^cb-/);
        for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) expect(svg, `${scene} ${id}`).toContain(`id="${id}"`);
      }
    expect(mascotArt("drive", { dark: false, hurry: false, km: 18.4 })).toContain(">18<");
  });
});

it("the words of who may have it go to nobody else's browser", () => {
  const w = clientWords(E, "office") as unknown as Record<string, Record<string, string>>;
  expect(Object.keys(w.mascot).sort()).toEqual(["name", "note", "off", "on", "set", "voice"]);
  expect(w.mascotSay).toBeUndefined();
});
