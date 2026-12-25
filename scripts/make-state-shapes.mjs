// Builds src/lib/state-shapes.ts from Natural Earth ne_10m_admin_1 GeoJSON (public domain).
// Usage: node scripts/make-state-shapes.mjs <path to ne_10m_admin_1 GeoJSON>
// Only the Indian states and territories are kept, simplified (Douglas-Peucker), as integer steps of 1e-4 degree.
import { readFileSync, writeFileSync } from "node:fs";

const CODES = {
  "Andaman and Nicobar": "AN", "Andhra Pradesh": "AP", "Arunachal Pradesh": "AR", Assam: "AS", Bihar: "BR", Chandigarh: "CH", Chhattisgarh: "CG",
  "Dadra and Nagar Haveli and Daman and Diu": "DH", Delhi: "DL", Goa: "GA", Gujarat: "GJ", Haryana: "HR", "Himachal Pradesh": "HP",
  "Jammu and Kashmir": "JK", Jharkhand: "JH", Karnataka: "KA", Kerala: "KL", Ladakh: "LA", Lakshadweep: "LD", "Madhya Pradesh": "MP",
  Maharashtra: "MH", Manipur: "MN", Meghalaya: "ML", Mizoram: "MZ", Nagaland: "NL", Odisha: "OD", Puducherry: "PY", Punjab: "PB",
  Rajasthan: "RJ", Sikkim: "SK", "Tamil Nadu": "TN", Telangana: "TG", Tripura: "TR", "Uttar Pradesh": "UP", Uttarakhand: "UK", "West Bengal": "WB",
};
const FINE = { KL: 0.003, DL: 0.003, LD: 0.002, PY: 0.003, CH: 0.003 };
const COARSE = 0.01;
const UNIT = 1e4;

const src = process.argv[2];
if (!src) { console.error("Give the path of the GeoJSON file."); process.exit(1); }
const geo = JSON.parse(readFileSync(src, "utf8"));

function distSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function dp(pts, tol) {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let best = -1, bi = -1;
    for (let k = i + 1; k < j; k++) {
      const d = distSeg(pts[k], pts[i], pts[j]);
      if (d > best) { best = d; bi = k; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([i, bi], [bi, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}
function simplifyRing(ring, tol) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const t = Math.min(tol, size / 8);
  // a closed ring: split at the point farthest from the start so Douglas-Peucker has two real segments
  let far = 0, fd = -1;
  ring.forEach((p, k) => { const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]); if (d > fd) { fd = d; far = k; } });
  const a = dp(ring.slice(0, far + 1), t), b = dp(ring.slice(far), t);
  const out = a.slice(0, -1).concat(b.slice(0, -1));
  return out.length >= 3 ? out : null;
}
function encode(ring) {
  let px = 0, py = 0;
  const out = [];
  for (const [x, y] of ring) {
    const ix = Math.round(x * UNIT), iy = Math.round(y * UNIT);
    out.push(ix - px, iy - py);
    px = ix; py = iy;
  }
  return out.join(" ");
}

const states = {};
for (const f of geo.features) {
  if (f.properties.adm0_a3 !== "IND") continue;
  const code = CODES[f.properties.name];
  if (!code) { console.error("Unknown state", f.properties.name); process.exit(1); }
  const tol = FINE[code] ?? COARSE;
  let polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  // Natural Earth puts Mahe about 30 km north of where it is (inside Kannur and Kasaragod), so that polygon is dropped and
  // Mahe is added by hand as a rough box around the town (11.7014 N, 75.536 E), about 2 km by 3 km.
  if (code === "PY") {
    polys = polys.filter((p) => !(p[0][0][0] > 75 && p[0][0][0] < 76));
    polys.push([[[75.527, 11.69], [75.545, 11.69], [75.545, 11.715], [75.527, 11.715], [75.527, 11.69]]]);
  }
  states[code] = [];
  for (const poly of polys) {
    const rings = poly.map((r) => simplifyRing(r, tol));
    if (!rings[0]) continue;
    states[code].push(rings.filter(Boolean).map(encode));
  }
}
const missing = Object.values(CODES).filter((c) => !states[c]);
if (missing.length) { console.error("No shape for", missing.join(", ")); process.exit(1); }

const body = Object.keys(states).sort().map((c) => `  ${c}: ${JSON.stringify(states[c])},`).join("\n");
const text = `// Outlines of the Indian states and union territories, for LOOKUP ONLY (which state is a point in). Never drawn.
// Source: Natural Earth ne_10m_admin_1 (public domain, https://www.naturalearthdata.com), simplified by scripts/make-state-shapes.mjs
// (Douglas-Peucker, about 0.01 degree; 0.003 for Kerala and Delhi). Borders are the map's own, so they can be a few hundred metres off.
// Server-only data: do not import this from a client component. Do not edit by hand; run the script again.
// Each state is a list of polygons; a polygon is a list of rings (the first is the outside, the others are holes);
// a ring is "dx dy dx dy ..." in steps of 1e-4 degree (x = longitude, y = latitude), each step from the one before.

/** Shape data: state code, then polygons, then rings (encoded steps). */
export const STATE_SHAPES: Record<string, string[][]> = {
${body}
};
`;
writeFileSync(new URL("../src/lib/state-shapes.ts", import.meta.url), text);
console.log("States:", Object.keys(states).length, "bytes:", Buffer.byteLength(text));
