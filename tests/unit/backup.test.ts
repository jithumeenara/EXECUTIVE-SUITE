import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { afterAll, describe, expect, it } from "vitest";
import { backupKey, decryptFrom, encryptTo } from "../../scripts/backup/crypt.mjs";
import { keepSets, readStamp, stamp } from "../../scripts/backup/keep.mjs";
import { serverFiles } from "../../scripts/backup/server-files.mjs";
import { offsite, sign } from "../../scripts/backup/s3.mjs";

const dir = mkdtempSync(join(tmpdir(), "es-backup-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const key = randomBytes(32);
const open = async (k: Buffer, file: string) => {
  const out: Buffer[] = [];
  await decryptFrom(k, file, new Writable({ write: (c, _, done) => (out.push(c), done()) }));
  return Buffer.concat(out);
};

describe("encrypted backup files", () => {
  it.each([0, 1, 1024 * 1024 - 1, 1024 * 1024, 1024 * 1024 + 1, 3 * 1024 * 1024])("comes back byte for byte (%i bytes)", async (size) => {
    const text = randomBytes(size);
    const file = join(dir, `a${size}`);
    const { bytes } = await encryptTo(key, Readable.from(size ? [text.subarray(0, 7), text.subarray(7)] : []), file);
    expect(bytes).toBe(size);
    // A few bytes turn up in any random file by chance, so this says something only from 16 bytes on.
    if (size >= 16) expect(readFileSync(file).includes(text.subarray(0, 64))).toBe(false);
    expect((await open(key, file)).equals(text)).toBe(true);
  });

  it("refuses another key, a changed byte, a cut-off file, swapped pieces and something else", async () => {
    const file = join(dir, "b");
    await encryptTo(key, Readable.from([randomBytes(2.5 * 1024 * 1024)]), file);
    const whole = readFileSync(file);
    const wrong = (name: string, bytes: Buffer) => (writeFileSync(join(dir, name), bytes), open(key, join(dir, name)));
    await expect(open(randomBytes(32), file)).rejects.toThrow(/another key/);
    const changed = Buffer.from(whole);
    changed[500_000] ^= 1;
    await expect(wrong("changed", changed)).rejects.toThrow(/changed/);
    const piece = 1024 * 1024 + 16;
    await expect(wrong("cut", whole.subarray(0, 36 + piece))).rejects.toThrow(/cut off/); // exactly at the end of a piece
    await expect(wrong("cut2", whole.subarray(0, whole.length - 1))).rejects.toThrow(/cut off/);
    await expect(wrong("swapped", Buffer.concat([whole.subarray(0, 36), whole.subarray(36 + piece, 36 + 2 * piece), whole.subarray(36, 36 + piece), whole.subarray(36 + 2 * piece)]))).rejects.toThrow(/changed/);
    await expect(wrong("other", Buffer.from("not a backup, but long enough to have a head of its own"))).rejects.toThrow(/not a backup file/);
    await expect(wrong("empty", Buffer.alloc(0))).rejects.toThrow(/not a complete/);
  });

  it("reads the key as base64, base64url or hex, and nothing shorter", () => {
    expect(backupKey(key.toString("base64")).equals(key)).toBe(true);
    expect(backupKey(key.toString("base64url")).equals(key)).toBe(true);
    expect(backupKey(key.toString("hex")).equals(key)).toBe(true);
    for (const bad of ["", undefined, "password", randomBytes(16).toString("base64")]) expect(() => backupKey(bad)).toThrow(/32 random bytes/);
  });
});

describe("which backups stay", () => {
  const nights = (n: number) => Array.from({ length: n }, (_, i) => stamp(new Date(Date.UTC(2026, 11, 17, 20, 30) - i * 86_400_000)));
  it("seven days, four weeks and six months", () => {
    const all = nights(365);
    const kept = [...keepSets(all)].sort().reverse();
    expect(kept.slice(0, 7)).toEqual(all.slice(0, 7));
    expect(kept.length).toBeLessThanOrEqual(7 + 4 + 6);
    expect(kept.length).toBeGreaterThanOrEqual(14);
    expect(readStamp(kept.at(-1)!).getUTCMonth()).toBe(6); // July, six months with December
  });
  it("after missed nights the old ones stay; the newest always does", () => {
    const old = nights(365).slice(200, 203);
    expect(keepSets(old).size).toBe(3);
    expect(keepSets([])).toEqual(new Set());
    const twice = ["2026-12-17T01-00-00Z", "2026-12-17T20-30-00Z"];
    expect(keepSets(twice)).toEqual(new Set([twice[1]]));
  });
});

describe("the off-site store", () => {
  it("signs as Amazon's published example", () => {
    const h = sign({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      headers: { Range: "bytes=0-9" },
      payload: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      keyId: "AKIAIOSFODNN7EXAMPLE",
      secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      region: "us-east-1",
      now: new Date("2013-05-24T00:00:00Z"),
    });
    expect(h.authorization).toContain("Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  });

  it("is off without settings, and refuses half settings and plain http", () => {
    expect(offsite({})).toBeNull();
    expect(() => offsite({ BACKUP_S3_ENDPOINT: "https://x.example" })).toThrow(/together/);
    expect(() => offsite({ BACKUP_S3_ENDPOINT: "http://x.example", BACKUP_S3_BUCKET: "b", BACKUP_S3_KEY_ID: "k", BACKUP_S3_SECRET: "s" })).toThrow(/https/);
  });

  it("puts, lists in pages, gets and removes; a refusal is an error", async () => {
    const files = new Map<string, Buffer>();
    const server = createServer(async (req, res) => {
      const url = new URL(req.url!, "http://x");
      const name = decodeURIComponent(url.pathname).replace(/^\/bucket\/?/, "");
      if (!req.headers.authorization?.startsWith("AWS4-HMAC-SHA256 Credential=id/")) return res.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
      if (req.method === "PUT") {
        const body: Buffer[] = [];
        for await (const c of req) body.push(c as Buffer);
        files.set(name, Buffer.concat(body));
        return res.writeHead(200).end();
      }
      if (req.method === "DELETE") return (files.delete(name), res.writeHead(204).end());
      if (name) return files.has(name) ? res.end(files.get(name)) : res.writeHead(404).end("<Error><Code>NoSuchKey</Code></Error>");
      const all = [...files.keys()];
      const from = Number(url.searchParams.get("continuation-token") ?? 0);
      const more = from + 1 < all.length;
      res.end(`<R>${all.slice(from, from + 1).map((k) => `<Key>${k}</Key><Size>${files.get(k)!.length}</Size>`).join("")}<IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${from + 1}</NextContinuationToken>` : ""}</R>`);
    }).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const settings = { BACKUP_S3_ENDPOINT: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, BACKUP_S3_BUCKET: "bucket", BACKUP_S3_KEY_ID: "id", BACKUP_S3_SECRET: "s" };
    try {
      const store = offsite(settings)!;
      const file = join(dir, "put");
      writeFileSync(file, randomBytes(300_000));
      for (const k of ["db/a.esb", "files/b c.esb"]) await store.put(k, file);
      expect(await store.list()).toEqual(new Map([["db/a.esb", 300_000], ["files/b c.esb", 300_000]]));
      await store.get("files/b c.esb", join(dir, "got"));
      expect(readFileSync(join(dir, "got")).equals(readFileSync(file))).toBe(true);
      await store.remove("db/a.esb");
      expect([...(await store.list()).keys()]).toEqual(["files/b c.esb"]);
      await expect(store.get("gone", join(dir, "gone"))).rejects.toThrow(/404 NoSuchKey/);
      await expect(offsite({ ...settings, BACKUP_S3_KEY_ID: "other" })!.list()).rejects.toThrow(/403 AccessDenied/);
    } finally {
      server.close();
    }
  });
});

describe("a database folder brought back to a minute", () => {
  // On Ubuntu the settings live in /etc/postgresql, so a base backup has none and would not start.
  it("gets its own settings: local socket only, no network, nothing replaced", () => {
    const data = join(dir, "restored");
    mkdirSync(data);
    expect(serverFiles(data)).toEqual(["postgresql.conf", "pg_hba.conf", "pg_ident.conf"]);
    const conf = readFileSync(join(data, "postgresql.conf"), "utf8");
    expect(conf).toMatch(/^listen_addresses = ''$/m);
    expect(conf).not.toMatch(/include/);
    const hba = readFileSync(join(data, "pg_hba.conf"), "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#"));
    expect(hba).toEqual(["local all all peer"]);
    expect(existsSync(join(data, "pg_ident.conf"))).toBe(true);

    writeFileSync(join(data, "pg_hba.conf"), "mine\n");
    rmSync(join(data, "postgresql.conf"));
    expect(serverFiles(data)).toEqual(["postgresql.conf"]);
    expect(readFileSync(join(data, "pg_hba.conf"), "utf8")).toBe("mine\n");
  });
});
