import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SecretKeyError, openSecret, sealSecret, settingsKey } from "@/lib/secret-box";

const key = randomBytes(32);

describe("secret box", () => {
  it("round-trips and never stores the plain text", () => {
    const sealed = sealSecret("123456789:secret-token", "telegram.botToken", key);
    expect(sealed).not.toContain("secret-token");
    expect(openSecret(sealed, "telegram.botToken", key)).toBe("123456789:secret-token");
  });
  it("uses a fresh IV each time", () => {
    expect(sealSecret("same", "k", key)).not.toBe(sealSecret("same", "k", key));
  });
  it("refuses a value moved to another setting", () => {
    const sealed = sealSecret("abc", "maps.apiKey", key);
    expect(() => openSecret(sealed, "train.apiKey", key)).toThrow();
  });
  it("refuses tampering and the wrong key", () => {
    const sealed = sealSecret("abc", "k", key);
    const parts = sealed.split(".");
    parts[3] = Buffer.from("xyz").toString("base64url");
    expect(() => openSecret(parts.join("."), "k", key)).toThrow();
    expect(() => openSecret(sealed, "k", randomBytes(32))).toThrow();
  });
  it("requires a 32-byte key", () => {
    expect(() => settingsKey(undefined)).toThrow(SecretKeyError);
    expect(() => settingsKey(randomBytes(16).toString("base64url"))).toThrow(SecretKeyError);
    expect(settingsKey(key.toString("base64url")).length).toBe(32);
  });
});
