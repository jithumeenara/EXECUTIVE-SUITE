import { describe, expect, it } from "vitest";
import { privateBefore, viewFor, viewForStaffRow } from "@/lib/programme-privacy";

const pa = { id: "pa1", role: "pa" as const };
const other = { id: "pa2", role: "pa" as const };

describe("who sees a private programme", () => {
  it("an open programme: everybody who sees the executive", () => {
    expect(viewFor(other, { privacy: "OPEN", chosenUserIds: [] })).toBe("full");
  });
  it("Admins, the Global Administrator and the executive always see it whole", () => {
    for (const role of ["admin", "superadmin", "executive"] as const) {
      expect(viewFor({ id: "x", role }, { privacy: "HIDDEN", chosenUserIds: [] })).toBe("full");
    }
  });
  it("a chosen PA or staff login sees it whole", () => {
    expect(viewFor(pa, { privacy: "HIDDEN", chosenUserIds: ["pa1"] })).toBe("full");
    expect(viewFor({ id: "s1", role: "staff" }, { privacy: "BUSY", chosenUserIds: ["s1"] })).toBe("full");
  });
  it("anybody else: busy or nothing, as the Admin chose", () => {
    expect(viewFor(other, { privacy: "BUSY", chosenUserIds: ["pa1"] })).toBe("busy");
    expect(viewFor(other, { privacy: "HIDDEN", chosenUserIds: ["pa1"] })).toBe("none");
    expect(viewFor({ id: "s9", role: "staff" }, { privacy: "HIDDEN", chosenUserIds: [] })).toBe("none");
  });
  it("staff without a login: only when chosen", () => {
    expect(viewForStaffRow("d1", { privacy: "HIDDEN", chosenDriverIds: ["d1"] })).toBe("full");
    expect(viewForStaffRow("d2", { privacy: "HIDDEN", chosenDriverIds: ["d1"] })).toBe("none");
    expect(viewForStaffRow("d2", { privacy: "BUSY", chosenDriverIds: [] })).toBe("busy");
    expect(viewForStaffRow("d2", { privacy: "OPEN", chosenDriverIds: [] })).toBe("full");
  });
});

describe("private programmes a forecast passes through", () => {
  const at = (h: number) => new Date(`2027-01-10T${String(h).padStart(2, "0")}:00:00+05:30`);
  const day = [
    { id: "a", start: at(9), privacy: "OPEN", status: "CONFIRMED" },
    { id: "h", start: at(11), privacy: "HIDDEN", status: "CONFIRMED" },
    { id: "b", start: at(12), privacy: "BUSY", status: "ONGOING" },
    { id: "d", start: at(10), privacy: "HIDDEN", status: "DRAFT" },
    { id: "x", start: at(10), privacy: "HIDDEN", status: "CANCELLED" },
    { id: "c", start: at(16), privacy: "OPEN", status: "PLANNED" },
  ];
  it("lists the private ones on the schedule that start before it, drafts and called-off ones left out", () => {
    expect(privateBefore(day, at(16))).toEqual(["h", "b"]);
    expect(privateBefore(day, at(11))).toEqual([]);
  });

  it("with drafts, for a time worked out with drafts in the day (leave-by)", () => {
    expect(privateBefore(day, at(16), { drafts: true })).toEqual(["h", "b", "d"]);
  });
});
