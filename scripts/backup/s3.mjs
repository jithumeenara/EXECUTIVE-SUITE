// The few calls needed to keep a copy of the backups in an S3-compatible store (Cloudflare R2):
// list, put, get, delete. Signed with AWS Signature Version 4. Only encrypted files are sent.
import { createHash, createHmac } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { rename, rm, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const hex = (v) => createHash("sha256").update(v).digest("hex");
const hmac = (k, v) => createHmac("sha256", k).update(v).digest();
/** RFC 3986, as the signature needs it (encodeURIComponent leaves ! ' ( ) * alone). */
const enc = (v) => encodeURIComponent(v).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The headers of a signed request. `headers` are signed too. */
export function sign({ method, url, headers = {}, payload = "UNSIGNED-PAYLOAD", keyId, secret, region = "auto", now = new Date() }) {
  const time = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = time.slice(0, 8);
  const all = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host: url.host, "x-amz-content-sha256": payload, "x-amz-date": time };
  const names = Object.keys(all).sort();
  const query = [...url.searchParams].map(([k, v]) => `${enc(k)}=${enc(v)}`).sort().join("&");
  const path = url.pathname.split("/").map((p) => enc(decodeURIComponent(p))).join("/");
  const request = [method, path, query, ...names.map((n) => `${n}:${all[n]}`), "", names.join(";"), payload].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const key = ["aws4_request", "s3", region, day].reduceRight((k, part) => hmac(k, part), `AWS4${secret}`);
  const signature = createHmac("sha256", key).update(["AWS4-HMAC-SHA256", time, scope, hex(request)].join("\n")).digest("hex");
  delete all.host;
  return { ...all, authorization: `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}` };
}

const text = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))].map((m) => m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&"));

/** Null when no off-site store is set up. */
export function offsite(env) {
  const { BACKUP_S3_ENDPOINT: endpoint, BACKUP_S3_BUCKET: bucket, BACKUP_S3_KEY_ID: keyId, BACKUP_S3_SECRET: secret, BACKUP_S3_REGION: region = "auto" } = env;
  if (!endpoint && !bucket) return null;
  if (!endpoint || !bucket || !keyId || !secret) throw new Error("Off-site copy: set BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_KEY_ID and BACKUP_S3_SECRET together.");
  const base = new URL(endpoint);
  if (base.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(base.hostname)) throw new Error("BACKUP_S3_ENDPOINT must start with https://");

  async function call(method, key, { query = {}, headers = {}, body, ok = [200] } = {}) {
    const url = new URL(`/${bucket}${key ? `/${key.split("/").map(enc).join("/")}` : ""}`, base);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const r = await fetch(url, { method, headers: sign({ method, url, headers, keyId, secret, region }), body, redirect: "error", ...(body ? { duplex: "half" } : {}) });
    if (!ok.includes(r.status)) throw new Error(`Off-site store: ${method} answered ${r.status} ${text(await r.text().catch(() => ""), "Code")[0] ?? ""}`.trim());
    return r;
  }

  return {
    where: `${base.hostname}/${bucket}`,
    /** Name → size of everything there. */
    async list() {
      const out = new Map();
      let token;
      do {
        const xml = await (await call("GET", "", { query: { "list-type": "2", ...(token ? { "continuation-token": token } : {}) } })).text();
        const keys = text(xml, "Key");
        const sizes = text(xml, "Size");
        keys.forEach((k, i) => out.set(k, Number(sizes[i])));
        token = text(xml, "IsTruncated")[0] === "true" ? text(xml, "NextContinuationToken")[0] : undefined;
      } while (token);
      return out;
    },
    async put(key, file) {
      const { size } = await stat(file);
      await (await call("PUT", key, { headers: { "content-length": size, "content-type": "application/octet-stream" }, body: Readable.toWeb(createReadStream(file)) })).arrayBuffer();
    },
    async get(key, file) {
      const r = await call("GET", key);
      try {
        await pipeline(Readable.fromWeb(r.body), createWriteStream(`${file}.part`, { mode: 0o600 }));
        await rename(`${file}.part`, file);
      } catch (err) {
        await rm(`${file}.part`, { force: true });
        throw err;
      }
    },
    async remove(key) {
      await call("DELETE", key, { ok: [200, 204, 404] });
    },
  };
}
