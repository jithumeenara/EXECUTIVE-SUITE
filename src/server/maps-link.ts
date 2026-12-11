import "server-only";
import { coordsFromMapsText, inIndia, isFollowableHost, parseMapsLink, placeNameFromMapsText, type FoundPosition } from "@/lib/maps-link";

// Follows a Google Maps short link (maps.app.goo.gl) to the full link and reads the position from
// it. Only redirects are followed, only to Google Maps hosts (exact names), at most MAX_HOPS, each
// with a short timeout. No API key, no Google page is parsed except the short-link service's own reply.

const MAX_HOPS = 5;
const TIMEOUT_MS = 5000;
const MAX_BODY = 64_000;
/** Per person: at most this many look-ups a minute (each may wait on Google for a few seconds). */
const PER_MINUTE = 10;
const recent = new Map<string, number[]>();

/** True when this person may look up another link now (in memory; enough for one office server). */
export function allowLookup(userId: string, now = Date.now()): boolean {
  const list = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= PER_MINUTE) {
    recent.set(userId, list);
    return false;
  }
  list.push(now);
  recent.set(userId, list);
  if (recent.size > 500) for (const [k, v] of recent) if (v.every((t) => now - t >= 60_000)) recent.delete(k);
  return true;
}

export type MapsLinkResult = { ok: true; position: FoundPosition; name: string | null; outsideIndia: boolean } | { ok: false; error: string };

const NO_POSITION =
  "This link has no position in it (it names a place only). In Google Maps, press and hold on the spot to drop a pin, then Share and paste that link.";

export async function coordinatesFromMapsLink(text: string): Promise<MapsLinkResult> {
  const parsed = parseMapsLink(text);
  if (!parsed) return { ok: false, error: "Paste a Google Maps link (google.com/maps… or maps.app.goo.gl/…)." };

  let current = https(parsed.url);
  let name = placeNameFromMapsText(current.href);
  const found = (position: FoundPosition | null): MapsLinkResult | null =>
    position ? { ok: true, position, name, outsideIndia: !inIndia(position) } : null;

  const direct = found(coordsFromMapsText(current.href));
  if (direct) return direct;
  if (!parsed.short) return { ok: false, error: NO_POSITION };

  for (let hop = 0; hop < MAX_HOPS; hop++) {
    let res: Response;
    try {
      res = await fetch(current.href, {
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; venue-link-check)" },
      });
    } catch {
      return { ok: false, error: "Could not open the link just now. Check the internet connection and try again, or enter the numbers yourself." };
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) break;
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        break;
      }
      // Reading the position out of the next address is plain text work (nothing is fetched), so it
      // is done first: a consent page's address carries the maps link in its "continue" part.
      name = name ?? placeNameFromMapsText(next.href);
      const hit = found(coordsFromMapsText(next.href));
      if (hit) return hit;
      if ((next.protocol !== "https:" && next.protocol !== "http:") || next.port || next.username || next.password || !isFollowableHost(next.hostname)) {
        return { ok: false, error: NO_POSITION };
      }
      current = https(next);
      continue;
    }
    // Some short links answer with a page that carries the full link: read only that reply, capped.
    if (res.ok && (current.hostname === "maps.app.goo.gl" || current.hostname === "goo.gl")) {
      const body = (await readCapped(res).catch(() => null)) ?? "";
      name = name ?? placeNameFromMapsText(body);
      const hit = found(coordsFromMapsText(body));
      if (hit) return hit;
    } else {
      await res.body?.cancel();
    }
    break;
  }
  return { ok: false, error: NO_POSITION };
}

/** Always over https (a plain http link is upgraded, so nobody on the way can change the answer). */
function https(url: URL): URL {
  if (url.protocol === "https:") return url;
  const u = new URL(url.href);
  u.protocol = "https:";
  return u;
}

async function readCapped(res: Response): Promise<string | null> {
  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BODY) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return new TextDecoder().decode(Buffer.concat(chunks).subarray(0, MAX_BODY));
}
