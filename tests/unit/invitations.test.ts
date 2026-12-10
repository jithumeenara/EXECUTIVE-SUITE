import { describe, expect, it } from "vitest";
import { INVITATION_TRANSITIONS, INVITATION_STATUSES, inviter, isOpen, replyUrgency } from "@/lib/invitations";

describe("invitation register rules", () => {
  const open = { status: "RECEIVED" as const, replied: false };

  it("marks replies overdue, due today and due soon", () => {
    expect(replyUrgency({ ...open, replyBy: "2026-12-10" }, "2026-12-11")).toBe("overdue");
    expect(replyUrgency({ ...open, replyBy: "2026-12-11" }, "2026-12-11")).toBe("today");
    expect(replyUrgency({ ...open, replyBy: "2026-12-12" }, "2026-12-11")).toBe("soon");
    expect(replyUrgency({ ...open, replyBy: "2026-12-13" }, "2026-12-11")).toBe("soon");
    expect(replyUrgency({ ...open, replyBy: "2026-12-14" }, "2026-12-11")).toBeNull();
  });

  it("works across month and year ends", () => {
    expect(replyUrgency({ ...open, replyBy: "2027-01-01" }, "2026-12-31")).toBe("soon");
    expect(replyUrgency({ ...open, replyBy: "2026-12-31" }, "2027-01-01")).toBe("overdue");
  });

  it("is quiet once the reply is sent or when there is no reply-by date", () => {
    expect(replyUrgency({ status: "DECLINED", replied: true, replyBy: "2026-12-01" }, "2026-12-11")).toBeNull();
    expect(replyUrgency({ ...open, replyBy: null }, "2026-12-11")).toBeNull();
  });

  it("allows every status to be changed, but never to itself", () => {
    for (const s of INVITATION_STATUSES) {
      expect(INVITATION_TRANSITIONS[s]).not.toContain(s);
      expect(INVITATION_TRANSITIONS[s].length).toBeGreaterThan(0);
    }
    expect(isOpen("RECEIVED")).toBe(true);
    expect(isOpen("CONSIDERING")).toBe(true);
    expect(isOpen("ACCEPTED")).toBe(false);
  });

  it("names the organisation first", () => {
    expect(inviter({ fromName: "K. Menon", organisation: "Rotary Club Varkala" })).toBe("Rotary Club Varkala (K. Menon)");
    expect(inviter({ fromName: "K. Menon", organisation: null })).toBe("K. Menon");
  });
});
