import { describe, expect, it } from "vitest";
import { botWords } from "@/lib/bot-words";
import { finishQuestion, formatDay, helpText, startQuestion } from "@/lib/telegram-format";
import { overKeyboard, overText, sheetText, tripKeyboard, tripRefused, tripText, type OverCard, type TripCard } from "@/lib/staff-message";
import { stationKeyboard, stationText } from "@/lib/station-question";

const at = (hhmm: string) => new Date(`2026-12-18T${hhmm}:00+05:30`);
const ID = "01a25fa9-e1cc-708b-a94b-f835cdf4885f";
const ML = /[ഀ-ൿ]/; // Malayalam letters
const EN = /[A-Za-z]{3,}/;

describe("Telegram messages in the chosen language", () => {
  it("office messages: English as before, Malayalam alone, or both", () => {
    const q = { programmeId: ID, title: "Harbour visit", executive: "Jithu", start: "11:00", venue: null, ended: false };
    expect(startQuestion(q).text).toBe(startQuestion(q, "en").text);
    const ml = startQuestion(q, "ml").text.replace("Harbour visit", "").replace("Jithu", "");
    expect(ml).toMatch(ML);
    expect(ml).not.toMatch(EN);
    expect(startQuestion(q, "both").text).toContain("തുടങ്ങിയോ? · Has it started?");
    expect(finishQuestion({ ...q, end: at("12:00") }, "ml").keyboard.inline_keyboard[0][0].text).toBe("✅ കഴിഞ്ഞു");
    const day = (lang: "ml" | "en") => formatDay("Day", [{ executive: null, lines: [{ start: "09:00", end: "10:00", title: "T", venue: null, status: "S", cancelled: false, lateMinutes: 5, leaveBy: "10:05" }] }], lang);
    expect(day("ml")).toContain("10:05-ന് പുറപ്പെടണം");
    expect(day("ml")).not.toContain("Leave by");
    expect(day("en")).toContain("Leave by 10:05");
    expect(helpText("ml")).toContain("ഇന്നത്തെ പരിപാടികൾ");
    expect(helpText("ml")).toContain("<b>today</b>"); // the commands stay the words the bot reads
  });

  it("staff messages: Malayalam alone, English alone, or both (as before)", () => {
    const trip: TripCard = { id: ID, executive: "Jithu", plannedDeparture: at("08:00"), actualDeparture: at("08:02"), actualArrival: null, cancelled: false, may: { departed: true, arrived: true }, legs: [{ start: at("08:00"), end: at("08:45"), mode: "ROAD_OWN_CAR", from: "Home", to: "Hall", vehicle: null, pickup: null }] };
    expect(tripText(trip, "ml")).toContain("08:02-ന് പുറപ്പെട്ടു");
    expect(tripText(trip, "ml")).not.toContain("Left at");
    expect(tripText(trip, "en")).toContain("Left at 08:02");
    expect(tripText(trip, "en")).not.toMatch(ML);
    expect(tripKeyboard(trip, "en").inline_keyboard[0][0].text).toBe("🏁 Arrived");
    expect(tripText(trip)).toBe(tripText(trip, "both"));
    const over: OverCard = { id: ID, title: "Library", venue: null, executive: "Jithu", start: at("09:00"), end: at("10:00"), state: "ask" };
    expect(overText(over, "en").split("\n")[0]).toBe("❓ <b>Is it over?</b>");
    expect(overKeyboard(over, "ml").inline_keyboard[0][0].text).toBe("✅ കഴിഞ്ഞു");
    expect(sheetText("2026-12-18", "2026-12-17", [], false, "en")).not.toMatch(ML);
    expect(tripRefused("not-yours", "en")).toBe("You can mark only your own trips.");
    const s = { mode: "TRAIN", reference: "16301", toPlace: "Kozhikode", executive: "Jithu", expected: at("10:40"), late: 20 };
    expect(stationText(s, "en")).not.toMatch(ML);
    expect(stationText(s, "en")).toContain("20 min late");
    expect(stationKeyboard(ID, at("10:40"), "ml").inline_keyboard[0][0].text).toBe("✅ എത്തി");
  });

  it("bot replies keep the old English, escape names, and somebody unknown gets both", () => {
    const en = botWords("en");
    expect(en.alreadyLonger("Visit", at("12:15"))).toBe("ℹ️ “Visit” was already updated: expected to end 12:15. Nothing changed.");
    expect(en.changed("A <b>", en.done.start, "R&D", "10:00")).toBe("✅ “A &lt;b&gt;” marked started\n👤 R&amp;D · 10:00");
    expect(botWords("ml").hello("<x>")).toBe("👋 <b>നമസ്കാരം &lt;x&gt;</b>");
    expect(botWords("both").notLinked).toMatch(/ബന്ധിപ്പിച്ചിട്ടില്ല[\s\S]*This chat is not linked/);
    for (const lang of ["ml", "en", "both"] as const) expect(Object.keys(botWords(lang).phoneRefused)).toHaveLength(5);
  });

  it("a name in the test message is escaped once, not twice", () => {
    expect(botWords("en").test("Anu & <Co>")).toContain("<b>Test message for Anu &amp; &lt;Co&gt;</b>");
    expect(botWords("en").testReceived("Anu & Co")).toContain("<b>Anu &amp; Co: test message received</b>");
    expect(botWords("ml").test("A & B")).not.toContain("&amp;amp;");
  });
});
