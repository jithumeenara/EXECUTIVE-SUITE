import { createHash, randomBytes } from "node:crypto";

// Invitation tokens: 256 random bits, sent only in the link. The database keeps a SHA-256 hash,
// so a database leak does not reveal working links.
export const INVITE_DAYS = 3;

export function newInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Only well-formed tokens are looked up (43 base64url characters). */
export const isInviteTokenShape = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);
