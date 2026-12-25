import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { allowLookup } from "@/server/maps-link";
import { browserKey, claimMapsCall, mapsSwitchedOff } from "@/server/google-maps";

// The Google map itself, in a frame of its own. Google's script needs a wider Content-Security-Policy
// than the app allows, so it lives only in here; the app's pages keep theirs. One opening is one
// "map load" of Google's free amount: it is counted here, and past the free amount no key is given out.

const NONCE = () => randomBytes(18).toString("base64");

const CSS = `html,body,#map{height:100%;margin:0}body{font-family:"Anek Malayalam",system-ui,sans-serif;background:#eef1ec}
body.dark{background:#1b2126}
.pin,.many{position:absolute;padding:0;border:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.pin{width:44px;height:48px;margin:-46px 0 0 -22px}
.pin svg{display:block;width:34px;height:44px;margin:0 auto;filter:drop-shadow(0 1px 2px #0005);transition:transform .16s cubic-bezier(.2,.8,.2,1);transform-origin:50% 100%}
.pin[aria-pressed=true]{z-index:5}.pin[aria-pressed=true] svg{transform:scale(1.22)}
.pin b{position:absolute;right:-1px;top:-5px;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:10px;background:#1b1f27;color:#fff;font:700 12px/20px system-ui,sans-serif;text-align:center}
.pin span{position:absolute;left:50%;top:47px;transform:translateX(-50%);max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;color:#1b1f27;text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 3px #fff;pointer-events:none}
.dark .pin span{color:#fff;text-shadow:0 0 3px #000,0 0 3px #000,0 0 3px #000}
.many{width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid #fff;box-sizing:border-box;color:#fff;font:700 15px/1 system-ui,sans-serif;box-shadow:0 1px 4px #0005}
.pin:focus-visible,.many:focus-visible,#away:focus-visible{outline:3px solid #1a5fd0;outline-offset:2px;border-radius:12px}
#away{position:absolute;left:12px;bottom:28px;min-height:44px;padding:4px 14px;border:0;border-radius:12px;background:#fff;color:#1b1f27;font:600 14px/1.3 "Anek Malayalam",system-ui,sans-serif;box-shadow:0 1px 5px #0004;cursor:pointer}
.dark #away{background:#1b1f27;color:#fff}
@media (prefers-reduced-motion:no-preference){.pin.new svg{animation:drop .42s cubic-bezier(.2,.9,.3,1.15) both;animation-delay:var(--d,0ms)}
@keyframes drop{from{opacity:0;transform:translateY(-26px)}60%{opacity:1}to{transform:none}}}`;

export async function GET(request: Request) {
  await connection();
  const no = (status: number) => new Response(status === 401 ? "Sign in" : "Not found", { status, headers: { "Cache-Control": "no-store", "X-Frame-Options": "DENY" } });
  const user = await getCurrentUser();
  if (!user) return no(401);
  // Only inside this app's own page: an address opened by itself or by another site takes no map load.
  const from = request.headers.get("sec-fetch-site");
  const as = request.headers.get("sec-fetch-dest");
  if ((from && from !== "same-origin") || (as && as !== "iframe")) return no(404);

  const q = new URL(request.url).searchParams;
  const lang = q.get("lang") === "en" ? "en" : "ml";
  const dark = q.get("theme") === "dark";
  const key = await browserKey();
  const why = (await mapsSwitchedOff()) ? "off" : !key ? "noKey" : allowLookup(`map:${user.id}`, Date.now(), 15) && (await claimMapsCall("map")).ok ? null : "limit";
  const nonce = NONCE();
  const attr = why ? `data-fail="${why}"` : `data-key="${key}" data-lang="${lang}"${dark ? ' data-dark="1"' : ""}`;
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Map</title><style nonce="${nonce}">${CSS}</style></head><body${dark ? ' class="dark"' : ""}><div id="map" ${attr}></div><script nonce="${nonce}" src="/map-frame.js"></script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      // Google checks the site's address for the key: the origin only, never the page.
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      // Google's own list for a strict policy (Maps JavaScript API, content-security-policy, read 25 Dec 2026).
      "Content-Security-Policy": [
        "default-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "object-src 'none'",
        "frame-ancestors 'self'",
        `script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval' blob:`,
        "img-src 'self' https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com data:",
        "frame-src https://*.google.com",
        "connect-src 'self' https://*.googleapis.com https://*.google.com https://*.gstatic.com data: blob:",
        "font-src https://fonts.gstatic.com",
        `style-src 'nonce-${nonce}' https://fonts.googleapis.com`,
        "worker-src blob:",
      ].join("; "),
    },
  });
}
