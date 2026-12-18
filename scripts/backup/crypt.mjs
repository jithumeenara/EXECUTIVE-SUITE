// Encrypted backup files (".esb"). AES-256-GCM in pieces of 1 MiB, so a large file is never held in
// memory, and a changed, reordered or cut-off file is refused (the last piece is marked).
//
//   "ESB1" | 32 random bytes | piece 1 | piece 2 | … | last piece        piece = text + 16-byte tag
//
// Each file has its own key, made from the backup key and its random bytes (HKDF-SHA256). The nonce of
// a piece is its number and whether it is the last one.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const MAGIC = Buffer.from("ESB1");
const PIECE = 1024 * 1024;
const TAG = 16;
const HEAD = MAGIC.length + 32;

/** 32 bytes, written as base64url, base64 or hex. */
export function backupKey(text) {
  const v = String(text ?? "").trim();
  const key = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, "hex") : Buffer.from(v, "base64");
  if (key.length !== 32) throw new Error("BACKUP_KEY must be 32 random bytes (make one with: openssl rand -base64 32)");
  return key;
}

const fileKey = (key, salt) => Buffer.from(hkdfSync("sha256", key, salt, "executive-suite backup v1", 32));
function nonce(n, last) {
  const b = Buffer.alloc(12);
  b.writeUInt32BE(n, 7);
  b[11] = last ? 1 : 0;
  return b;
}

/** Cuts what comes in into pieces of `size`; `each(piece, number, last)` returns what goes out. */
function pieces(size, each, { head = 0, onHead } = {}) {
  let rest = Buffer.alloc(0);
  let n = 0;
  let headed = head === 0;
  return new Transform({
    transform(chunk, _, done) {
      try {
        rest = rest.length ? Buffer.concat([rest, chunk]) : chunk;
        if (!headed && rest.length >= head) {
          onHead(rest.subarray(0, head));
          rest = rest.subarray(head);
          headed = true;
        }
        // One piece is always kept back: only at the end it is known to be the last.
        while (headed && rest.length > size) {
          this.push(each(rest.subarray(0, size), n++, false));
          rest = rest.subarray(size);
        }
        done();
      } catch (err) {
        done(err);
      }
    },
    flush(done) {
      try {
        if (!headed) throw new Error("This is not a complete backup file.");
        this.push(each(rest, n, true));
        done();
      } catch (err) {
        done(err);
      }
    },
  });
}

export function encryptStream(key) {
  const salt = randomBytes(32);
  const own = fileKey(key, salt);
  const body = pieces(PIECE, (piece, n, last) => {
    const c = createCipheriv("aes-256-gcm", own, nonce(n, last));
    return Buffer.concat([n === 0 ? Buffer.concat([MAGIC, salt]) : Buffer.alloc(0), c.update(piece), c.final(), c.getAuthTag()]);
  });
  return body;
}

export function decryptStream(key) {
  let own;
  return pieces(
    PIECE + TAG,
    (piece, n, last) => {
      if (piece.length < TAG) throw new Error("This backup file is cut off.");
      const d = createDecipheriv("aes-256-gcm", own, nonce(n, last));
      d.setAuthTag(piece.subarray(piece.length - TAG));
      try {
        return Buffer.concat([d.update(piece.subarray(0, piece.length - TAG)), d.final()]);
      } catch {
        throw new Error("This backup file cannot be opened: another key, or it was changed or cut off.");
      }
    },
    {
      head: HEAD,
      onHead(head) {
        if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("This is not a backup file of Executive Suite.");
        own = fileKey(key, head.subarray(MAGIC.length));
      },
    },
  );
}

/** Passes everything on and tells its size and SHA-256 at the end. */
export function meter() {
  const hash = createHash("sha256");
  let bytes = 0;
  const t = new Transform({
    transform(chunk, _, done) {
      hash.update(chunk);
      bytes += chunk.length;
      done(null, chunk);
    },
  });
  return { stream: t, result: () => ({ bytes, sha256: hash.digest("hex") }) };
}

/** A stream into an encrypted file. Written under another name first: a half file never looks whole. */
export async function encryptTo(key, from, file) {
  const m = meter();
  const part = `${file}.part`;
  try {
    await pipeline(from, m.stream, encryptStream(key), createWriteStream(part, { mode: 0o600 }));
    await rename(part, file);
  } catch (err) {
    await rm(part, { force: true });
    throw err;
  }
  return m.result();
}

/** An encrypted file into `to` (a stream), checked to its end. */
export async function decryptFrom(key, file, to) {
  const m = meter();
  await pipeline(createReadStream(file), decryptStream(key), m.stream, to);
  return m.result();
}
