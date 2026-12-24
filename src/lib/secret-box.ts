// Encryption for secrets kept in the database (Telegram bot token, API keys).
//
// AES-256-GCM with a random 96-bit IV per value. The setting's key name is bound as
// additional authenticated data, so a ciphertext copied into another row will not decrypt.
// The 32-byte key comes from SETTINGS_ENCRYPTION_KEY (base64url) and never touches the database.
// Format: v1.<iv>.<tag>.<ciphertext>, each part base64url.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export class SecretKeyError extends Error {
  constructor() {
    super("SETTINGS_ENCRYPTION_KEY is missing or is not 32 bytes in base64url. Secrets cannot be saved or read.");
    this.name = "SecretKeyError";
  }
}

export function settingsKey(raw = process.env.SETTINGS_ENCRYPTION_KEY): Buffer {
  const key = raw ? Buffer.from(raw, "base64url") : Buffer.alloc(0);
  if (key.length !== 32) throw new SecretKeyError();
  return key;
}

const TAG_BYTES = 16;

export function sealSecret(plain: string, aad: string, key: Buffer = settingsKey()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

export function openSecret(sealed: string, aad: string, key: Buffer = settingsKey()): string {
  const [v, iv, tag, ct] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || ct === undefined) throw new Error("Unknown secret format.");
  const tagBytes = Buffer.from(tag, "base64url");
  // Only the full tag: a shortened one would be far easier to forge.
  if (tagBytes.length !== TAG_BYTES) throw new Error("Unknown secret format.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(tagBytes);
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}
