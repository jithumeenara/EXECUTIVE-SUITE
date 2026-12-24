import "server-only";
import { after } from "next/server";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { needsAsking, pairKey, readRoute, routePair, routeRequest, ROUTES_AT_ONCE } from "@/lib/road-route";
import type { Point } from "@/lib/travel-estimate";
import { claimMapsCall, mapsKey } from "@/server/google-maps";
import { GoogleError, googleCall, guardedHttp } from "@/server/maps-link";

// Road km and minutes from Google Routes API, kept in road_routes (one row per pair of points).
// Pages only read what is kept; a pair not asked yet is asked after the answer has gone to the
// browser (`after`), so a page never waits on Google and the same pair is never asked twice in a
// row. Calls count against the office's daily allowance (claimMapsCall "route"). The key never
// reaches the browser, a log or a message.

const TIMEOUT_MS = 6000;
/** After Google refuses the key, nothing is asked for this long (each try would use the allowance). */
const KEY_REST_MS = 15 * 60_000;
let keyRefusedAt = 0;
/** Pairs being asked right now (two pages at once ask once). */
const asking = new Set<string>();
/** No key, Google off, or today's allowance used: nothing is tried again before this time. */
let restUntil = 0;
const REST_MS = 10 * 60_000;
/** The pairs one request still has to ask, sent in one go after the answer (one after() a request). */
/** After the Global Admin changes the key or the settings: try again at once. */
export function wakeRoads(): void {
  restUntil = 0;
  keyRefusedAt = 0;
}

const requestPairs = cache(() => ({ pairs: new Map<string, { from: Point; to: Point }>(), scheduled: false }));

export type RoadAnswers = Map<string, { km: number; minutes: number }>;

/** What is kept for these pairs of points, and the pairs still to ask Google about. */
export async function keptRoads(db: Prisma.TransactionClient, pairs: { from: Point; to: Point }[], now = new Date()): Promise<{ roads: RoadAnswers; missing: { from: Point; to: Point }[] }> {
  const wanted = new Map<string, { a: string; b: string; from: Point; to: Point }>();
  for (const p of pairs) {
    const k = routePair(p.from, p.to);
    if (k) wanted.set(pairKey(k), { ...k, from: p.from, to: p.to });
  }
  const roads: RoadAnswers = new Map();
  if (!wanted.size) return { roads, missing: [] };
  const rows = await db.roadRoute
    .findMany({ where: { OR: [...wanted.values()].map((w) => ({ a: w.a, b: w.b })) }, select: { a: true, b: true, km: true, minutes: true, fetchedAt: true } });
  const kept = new Map(rows.map((r) => [pairKey(r), r]));
  const missing: { from: Point; to: Point }[] = [];
  for (const [k, w] of wanted) {
    const r = kept.get(k);
    if (r && r.km !== null && r.minutes !== null) roads.set(k, { km: r.km, minutes: r.minutes });
    if (needsAsking(r, now)) missing.push({ from: w.from, to: w.to });
  }
  return { roads, missing };
}

/**
 * Asks Google later, once the answer has gone out. Outside a request (the worker, a script) there
 * is nothing to wait for, so nothing is asked from here.
 */
export function askRoadsLater(pairs: { from: Point; to: Point }[]): void {
  if (!pairs.length || Date.now() < restUntil) return;
  try {
    const mine = requestPairs();
    for (const p of pairs) {
      const k = routePair(p.from, p.to);
      if (k) mine.pairs.set(pairKey(k), p);
    }
    if (mine.scheduled) return;
    mine.scheduled = true;
    // Read when it runs, so pairs added later in the same request go too.
    after(() => askRoads([...mine.pairs.values()]).catch(() => {}));
  } catch {
    // Not in a request.
  }
}

/**
 * Asks Google for pairs not kept yet (a few at a time) and keeps the answers. Quiet: without a
 * key, with Google switched off, or once today's allowance is used, nothing is asked.
 */
export async function askRoads(pairs: { from: Point; to: Point }[]): Promise<void> {
  if (!pairs.length) return;
  if (Date.now() - keyRefusedAt < KEY_REST_MS || Date.now() < restUntil) return;
  const key = await mapsKey();
  if (!key) {
    restUntil = Date.now() + REST_MS;
    return;
  }
  for (const p of pairs.slice(0, ROUTES_AT_ONCE)) {
    const k = routePair(p.from, p.to);
    if (!k || asking.has(pairKey(k))) continue;
    asking.add(pairKey(k));
    try {
      if ((await askOne(key, k, p)) === "stop") return;
    } finally {
      asking.delete(pairKey(k));
    }
  }
}

async function askOne(key: string, k: { a: string; b: string }, p: { from: Point; to: Point }): Promise<"stop" | "next"> {
  // Asked meanwhile by another page: leave it.
  const now = await prisma.roadRoute.findUnique({ where: { a_b: k }, select: { km: true, minutes: true, fetchedAt: true } });
  if (!needsAsking(now, new Date())) return "next";
  if (!(await claimMapsCall("route")).ok) {
    restUntil = Date.now() + REST_MS;
    return "stop";
  }
  let answer: { km: number; minutes: number } | null = null;
  try {
    const json = await googleCall(guardedHttp, key, {
      api: "Routes API",
      method: "POST",
      path: "/directions/v2:computeRoutes",
      // Distance and duration only: the Essentials price.
      fields: "routes.distanceMeters,routes.duration",
      timeoutMs: TIMEOUT_MS,
      body: routeRequest(p.from, p.to),
    });
    answer = readRoute(json);
  } catch (e) {
    // A key problem stops every call for a while. Anything else (network, Google busy) is kept
    // as "no road" and tried again after ROUTE_RETRY_DAYS, so it cannot use up the allowance.
    console.warn("Routes API:", e instanceof GoogleError ? e.message : "no answer");
    if (e instanceof GoogleError && e.key) {
      keyRefusedAt = Date.now();
      return "stop";
    }
  }
  await prisma.roadRoute.upsert({
    where: { a_b: k },
    create: { ...k, km: answer?.km ?? null, minutes: answer?.minutes ?? null },
    update: { km: answer?.km ?? null, minutes: answer?.minutes ?? null, fetchedAt: new Date() },
  });
  return "next";
}
