import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { openSecret, sealSecret } from "@/lib/secret-box";

// Security review 24 Dec 2026, item 7: a sealed value with a shortened GCM tag must not open
// (a short tag is far easier to forge for somebody who can write to the database).
describe("secret box tag length", () => {
  const key = randomBytes(32);
  it("opens a value with its full 16-byte tag", () => {
    expect(openSecret(sealSecret("abc", "k", key), "k", key)).toBe("abc");
  });
  it("refuses the same value with the tag cut to 4 bytes", () => {
    const [v, iv, tag, ct] = sealSecret("abc", "k", key).split(".");
    const short = Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url");
    expect(() => openSecret([v, iv, short, ct].join("."), "k", key)).toThrow();
  });
});
