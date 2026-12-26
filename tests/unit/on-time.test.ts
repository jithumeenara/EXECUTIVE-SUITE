import { describe, expect, it } from "vitest";
import { at } from "@/lib/alert-due";
import { momentOf, readTyped } from "@/lib/mark-time";
import { onTimeOf } from "@/lib/on-time";

const day = "2026-12-18";
const row = (id: string, arrived: string | null, x = {}) => ({ id, title: id, kind: "official", place: null, startsAt: at(day, "10:00"), reachAt: null, arrivedAt: arrived ? at(day, arrived) : null, ...x });

describe("on time", () => {
  it("up to five minutes late counts, early too; nobody marked is neither", () => {
    const r = onTimeOf([row("a", "09:40"), row("b", "10:05"), row("c", "10:06"), row("d", "10:26"), row("e", null)]);
    expect(r).toMatchObject({ onTime: 2, late: 2, unmarked: 1, averageLate: 16 });
  });
  it("against the time asked for, and never a private one", () => {
    expect(onTimeOf([row("a", "10:00", { reachAt: at(day, "09:30") })]).late).toBe(1);
    expect(onTimeOf([row("a", "10:00", { kind: "private" })]).rows).toEqual([]);
  });
});

describe("a time typed by hand", () => {
  const now = at(day, "10:30");
  const ref = at(day, "10:00");
  it("the one closest to when it should have been, never one to come", () => {
    expect(momentOf({ clock: "09:50" }, ref, now)).toEqual(at(day, "09:50"));
    expect(momentOf({ clock: "11:00" }, ref, now)).toBeNull();
    expect(momentOf({ clock: "23:50" }, at(day, "00:20"), at(day, "00:40"))).toEqual(at("2026-12-17", "23:50"));
  });
  it("without AM or PM both are tried", () => {
    expect(momentOf({ clock: "09:50", loose: true }, ref, now)).toEqual(at(day, "09:50"));
    expect(momentOf({ clock: "06:10", loose: true }, at(day, "18:00"), at(day, "18:20"))).toEqual(at(day, "18:10"));
    expect(momentOf({ clock: "12:10", loose: true }, at(day, "12:00"), at(day, "12:20"))).toEqual(at(day, "12:10"));
  });
  it("reads what people type in a chat", () => {
    expect(readTyped("9:50 am")).toEqual({ clock: "09:50" });
    expect(readTyped("9.50")).toEqual({ clock: "09:50", loose: true });
    expect(readTyped("6 pm")).toEqual({ clock: "18:00" });
    expect(readTyped("21:50")).toEqual({ clock: "21:50" });
    for (const bad of ["", "20", "later", "25:00", "9:75", "9:50 am <b>"]) expect(readTyped(bad)).toBeNull();
  });
});
