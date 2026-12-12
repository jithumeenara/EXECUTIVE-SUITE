import { describe, expect, it } from "vitest";
import { daysUntil, expiringDocuments, expiryState, normaliseRegistration } from "@/lib/fleet";
import { FIELD, maskPhone, openField, sealField } from "@/lib/field-crypto";

const d = (key: string) => new Date(`${key}T00:00:00.000Z`);
const TODAY = "2026-12-11";

describe("expiryState", () => {
  it("is valid up to and including the date", () => {
    expect(expiryState(d("2026-12-11"), TODAY)).toBe("soon");
    expect(expiryState(d("2026-12-10"), TODAY)).toBe("expired");
  });
  it("warns 30 days ahead", () => {
    expect(expiryState(d("2027-01-10"), TODAY)).toBe("soon");
    expect(daysUntil(d("2027-01-10"), TODAY)).toBe(30);
    expect(expiryState(d("2027-01-11"), TODAY)).toBe("ok");
    expect(expiryState(null, TODAY)).toBe("none");
  });
});

describe("expiringDocuments", () => {
  const vehicle = { id: "v1", registration: "KL 02 CD 5678", active: true, insuranceExpiry: d("2026-12-20"), fitnessExpiry: d("2028-01-01"), pucExpiry: d("2026-12-01"), permitExpiry: null };
  it("lists expired and soon documents, soonest first, and skips inactive ones", () => {
    const list = expiringDocuments(
      [
        { id: "d1", name: "Rahim", active: true, licenceExpiry: d("2027-01-05"), licence: "Driving licence" },
        { id: "d2", name: "Old driver", active: false, licenceExpiry: d("2020-01-01") },
      ],
      [vehicle, { ...vehicle, id: "v2", registration: "KL 01 X 1", active: false }],
      TODAY,
    );
    expect(list.map((x) => `${x.owner}: ${x.document} ${x.state} ${x.days}`)).toEqual([
      "KL 02 CD 5678: PUC (pollution) expired -10",
      "KL 02 CD 5678: Insurance soon 9",
      "Rahim: Driving licence soon 25",
    ]);
    expect(list[0].href).toBe("/travel/fleet/vehicles/v1");
  });
});

describe("normaliseRegistration", () => {
  it("writes Indian numbers one way", () => {
    expect(normaliseRegistration("kl-01-ab-1234")).toBe("KL 01 AB 1234");
    expect(normaliseRegistration("KL02CD5678")).toBe("KL 02 CD 5678");
    expect(normaliseRegistration("  kl 7 1 ")).toBe("KL 7 1");
  });
});

describe("field encryption", () => {
  process.env.SETTINGS_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64url");
  it("round-trips and is bound to the field", () => {
    const sealed = sealField("+91 90000 00001", FIELD.driverPhone)!;
    expect(sealed).not.toContain("90000");
    expect(openField(sealed, FIELD.driverPhone)).toBe("+91 90000 00001");
    expect(openField(sealed, FIELD.segmentDriverPhone)).toBeNull(); // copied into another column: refused
    expect(sealField("  ", FIELD.driverPhone)).toBeNull();
  });
  it("masks phones for lists", () => {
    expect(maskPhone("+91 90000 00001")).toBe("•••• 0001");
    expect(maskPhone(null)).toBeNull();
  });
});
