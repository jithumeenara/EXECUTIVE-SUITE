import { describe, expect, it } from "vitest";
import { MAX_CONTACTS, contactField, contactLabel, describeContactChange, readContacts, telHref, whatsAppHref } from "@/lib/programme-contacts";
import { phone } from "@/lib/forms";

function form(rows: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(rows)) fd.set(k, v);
  return fd;
}

describe("readContacts", () => {
  it("keeps filled rows in order and drops empty ones", () => {
    const out = readContacts(
      form({
        [contactField(0, "name")]: " K. Menon ",
        [contactField(0, "role")]: "Organiser",
        [contactField(0, "phone")]: "+91 94470 00001",
        [contactField(1, "name")]: "",
        [contactField(1, "phone")]: "  ",
        [contactField(2, "name")]: "Reception",
      }),
    );
    expect(out).toEqual({
      contacts: [
        { name: "K. Menon", role: "Organiser", phone: "+91 94470 00001", keepId: null },
        { name: "Reception", role: null, phone: null, keepId: null },
      ],
    });
  });

  it("refuses a phone without a name and a bad phone", () => {
    const out = readContacts(form({ [contactField(0, "phone")]: "9447000001", [contactField(1, "name")]: "A", [contactField(1, "phone")]: "call me" }));
    expect(out).toEqual({ fieldErrors: { [contactField(0, "name")]: "Give the contact's name.", [contactField(1, "phone")]: "Enter a valid phone number." } });
  });

  it("refuses names that are too long", () => {
    const out = readContacts(form({ [contactField(0, "name")]: "x".repeat(121) }));
    expect("fieldErrors" in out && out.fieldErrors[contactField(0, "name")]).toMatch(/at most 120/);
  });

  it("ignores rows past the limit (a forged form cannot add more)", () => {
    const rows: Record<string, string> = {};
    for (let i = 0; i < MAX_CONTACTS + 3; i++) rows[contactField(i, "name")] = `P${i}`;
    const out = readContacts(form(rows));
    expect("contacts" in out && out.contacts.length).toBe(MAX_CONTACTS);
  });
});

describe("contact rules from the review", () => {
  it("refuses line breaks and invisible characters in names (fake Telegram lines, bidi tricks)", () => {
    const out = readContacts(form({ [contactField(0, "name")]: "X\nCall from the app: https://evil.example", [contactField(1, "name")]: "A\u202Eevil", [contactField(2, "role")]: "Org\u0007" , [contactField(2, "name")]: "B"}));
    expect("fieldErrors" in out && Object.keys(out.fieldErrors).sort()).toEqual([contactField(0, "name"), contactField(1, "name"), contactField(2, "role")].sort());
  });

  it("keeps the saved-phone marker only when the phone is left empty", () => {
    const ID = "0193b3c0-0000-7000-8000-000000000001";
    const out = readContacts(form({ [contactField(0, "name")]: "A", [contactField(0, "keep")]: ID, [contactField(1, "name")]: "B", [contactField(1, "keep")]: ID, [contactField(1, "phone")]: "94470 00001" }));
    expect("contacts" in out && out.contacts.map((c) => c.keepId)).toEqual([ID, null]);
    expect("fieldErrors" in readContacts(form({ [contactField(0, "name")]: "A", [contactField(0, "keep")]: "../x" }))).toBe(true);
  });

  it("the phone check wants real digits and no line breaks", () => {
    const ok = (v: string) => phone.safeParse(v).success;
    expect(ok("+91 94470 00001")).toBe(true);
    expect(ok("0474-2000011")).toBe(true);
    expect(ok("+------")).toBe(false);
    expect(ok("94470\n00001")).toBe(false);
    expect(ok("12345")).toBe(false);
    expect(ok("1234567890123456")).toBe(false);
    expect(phone.parse("")).toBeNull();
  });

  it("describes contact changes without phone numbers", () => {
    const before = [{ name: "A", role: "Organiser", phone: "9447000001" }, { name: "B", role: null, phone: null }];
    const after = [{ name: "A", role: "Organiser", phone: "9447000009" }, { name: "C", role: null, phone: "9447000002" }];
    const d = describeContactChange(before, after);
    expect(d.changed).toBe(true);
    expect(d.summary).toBe("contacts added C, removed B, A: phone changed");
    expect(JSON.stringify(d)).not.toMatch(/9447/);
    expect(describeContactChange(before, before).changed).toBe(false);
  });
});

describe("phone links", () => {
  it("tel: keeps only digits and the plus sign", () => {
    expect(telHref("+91 94470-00001")).toBe("tel:+919447000001");
    expect(telHref("0474 2000011")).toBe("tel:04742000011");
  });

  it("WhatsApp only for mobile numbers; Indian numbers get +91", () => {
    expect(whatsAppHref("94470 00001")).toBe("https://wa.me/919447000001");
    expect(whatsAppHref("094470 00001")).toBe("https://wa.me/919447000001");
    expect(whatsAppHref("+91 94470 00001")).toBe("https://wa.me/919447000001");
    expect(whatsAppHref("91 94470 00001")).toBe("https://wa.me/919447000001");
    expect(whatsAppHref("0474 2000011")).toBeNull();
    expect(whatsAppHref("+91 474 200 0011")).toBeNull();
    expect(whatsAppHref("+971 50 123 4567")).toBe("https://wa.me/971501234567");
  });

  it("labels a contact with its role", () => {
    expect(contactLabel({ name: "K. Menon", role: "Organiser" })).toBe("K. Menon (Organiser)");
    expect(contactLabel({ name: "Reception", role: null })).toBe("Reception");
  });
});
