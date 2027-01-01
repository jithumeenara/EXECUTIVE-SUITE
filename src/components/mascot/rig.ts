// The body of the mascot (owner, 31 Dec 2026: "the joints are not right"). A small skeleton: shoulder,
// elbow, wrist and fingers, neck, ears and tail. Each scene says where the hands and the head want to be;
// springs bring them there, so that the shoulder leads, the hand follows and the ears and the tail come
// last. Everything is one path redrawn in the same coordinates, so no joint can open. No library.
import type { Act, Scene } from "@/lib/mascot";

/** Upper arm and forearm. */
const UPPER = 60;
const FORE = 60;
const REACH = (UPPER + FORE) * 0.985;
const SHOULDER = { l: { x: 153, y: 266 }, r: { x: 247, y: 266 } } as const;
const RAD = Math.PI / 180;

type Side = "l" | "r";
interface P {
  x: number;
  y: number;
}

/** Where everything wants to be. Angles in degrees; a hand's angle is 0 when it points up. */
const REST = {
  hop: 0,
  sway: 0,
  lean: 0,
  squash: 0,
  shrug: 0,
  headX: 0,
  headY: 0,
  headR: 0,
  footTap: 0,
  // The wrist, which way the elbow bends (1 out, -1 under), the hand, its palm (1 thumb inside), the fingers' curl.
  lx: 124,
  ly: 340,
  lb: 1,
  la: 176,
  lt: -1,
  l1: 0.55,
  l2: 0.6,
  l0: 0.5,
  rx: 276,
  ry: 340,
  rb: 1,
  ra: -176,
  rt: -1,
  r1: 0.55,
  r2: 0.6,
  r0: 0.5,
  // The face: eyes 1 open; arc 1 laughing, -1 asleep; lid cut and its tilt; brows; mouth.
  eye: 1,
  arc: -1,
  lid: 0,
  tilt: 0,
  browY: 0,
  browR: 4,
  smile: 1,
  open: 0,
  wide: 1,
  cheek: 0.65,
  flush: 0,
  gazeX: 0,
  gazeY: 0,
  // What it holds: the cup's tilt.
  prop: 0,
  // How far the face is turned to the side it walks to; 1 sits on the ground.
  turn: 0,
  sit: 0,
};
export type Pose = typeof REST;
type Key = keyof Pose;

/** How fast (times a second) and how loose each part follows: heavy parts slow, light parts quick and loose. */
const FEEL = (k: Key): [number, number] => {
  if (k === "hop" || k === "squash") return [3.4, 0.42];
  if (k === "sway" || k === "lean") return [1.1, 0.8];
  if (k === "shrug") return [3, 0.6];
  if (k.startsWith("head")) return [1.7, 0.62];
  if (/^[lr][xy]$/.test(k)) return [2.3, 0.68];
  if (/^[lr][bt]$/.test(k)) return [2.4, 0.9];
  if (/^[lr]a$/.test(k)) return [2.5, 0.52];
  if (/^[lr][012]$/.test(k)) return [3, 0.7];
  if (k === "eye") return [9, 1];
  if (k === "open" || k === "wide") return [8, 0.9];
  if (k === "gazeX" || k === "gazeY") return [6, 1];
  if (k === "footTap") return [5, 0.7];
  if (k === "prop") return [2, 0.8];
  if (k === "turn") return [2.4, 0.9];
  if (k === "sit") return [1.5, 0.82];
  return [4, 0.85];
};

class Spring {
  v = 0;
  constructor(
    public x: number,
    private f: number,
    private z: number,
  ) {}
  step(to: number, dt: number) {
    const w = 2 * Math.PI * this.f;
    this.v += (w * w * (to - this.x) - 2 * this.z * w * this.v) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

const dir = (deg: number): P => ({ x: Math.sin(deg * RAD), y: -Math.cos(deg * RAD) });
const angleOf = (a: P, b: P) => Math.atan2(b.x - a.x, a.y - b.y) / RAD;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const n1 = (n: number) => n.toFixed(1);
/** 0 to 1 and gently: `from` and `to` in seconds. */
const ease = (t: number, from: number, to: number) => {
  const k = clamp((t - from) / (to - from));
  return k * k * (3 - 2 * k);
};
const wave = (t: number, every: number, at = 0) => Math.sin((t / every + at) * 2 * Math.PI);
/** The nearest turn to an angle, so that a hand never goes round the long way. */
const near = (a: number, to: number) => a + Math.round((to - a) / 360) * 360;

/** Shoulder, elbow, wrist: the elbow where two bones of these lengths meet; half a bend looks turned towards us. */
export function elbowOf(s: P, w: P, bend: number, side: Side): { e: P; w: P } {
  let dx = w.x - s.x;
  let dy = w.y - s.y;
  let d = Math.hypot(dx, dy) || 0.001;
  if (d > REACH) {
    dx *= REACH / d;
    dy *= REACH / d;
    d = REACH;
  }
  const wrist = { x: s.x + dx, y: s.y + dy };
  const along = (UPPER ** 2 - FORE ** 2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2)) * bend * (side === "l" ? 1 : -1);
  return { e: { x: s.x + (dx / d) * along - (dy / d) * off, y: s.y + (dy / d) * along + (dx / d) * off }, w: wrist };
}

/** A soft arm around its three joints: the two sides of it. */
function sides(s: P, e: P, w: P, from: number) {
  // Rounded at the elbow, but through it.
  const c = { x: (e.x - (s.x + w.x) / 8) / 0.75, y: (e.y - (s.y + w.y) / 8) / 0.75 };
  const c1 = { x: mix(e.x, c.x, 0.62) * 0.8 + s.x * 0.2, y: mix(e.y, c.y, 0.62) * 0.8 + s.y * 0.2 };
  const c2 = { x: mix(e.x, c.x, 0.62) * 0.8 + w.x * 0.2, y: mix(e.y, c.y, 0.62) * 0.8 + w.y * 0.2 };
  const a: string[] = [];
  const b: string[] = [];
  const N = 16;
  for (let i = 0; i <= N; i += 1) {
    const t = from + ((1 - from) * i) / N;
    const u = 1 - t;
    const x = u * u * u * s.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * w.x;
    const y = u * u * u * s.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * w.y;
    let tx = 3 * u * u * (c1.x - s.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (w.x - c2.x);
    let ty = 3 * u * u * (c1.y - s.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (w.y - c2.y);
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    const r = mix(23.5, 18.5, t);
    a.push(`${n1(x - ty * r)} ${n1(y + tx * r)}`);
    b.push(`${n1(x + ty * r)} ${n1(y - tx * r)}`);
  }
  return { a: `M${a.join("L")}`, b: `M${b.join("L")}`, fill: `M${a.join("L")}A18.5 18.5 0 0 0 ${b.at(-1)}L${b.reverse().join("L")}A23.5 23.5 0 0 0 ${a[0]}Z` };
}

/** A line of the tail and how wide it is there; it is bent joint by joint. */
const TAIL: [number, number, number][] = [
  [232, 356, 22],
  [276, 358, 31],
  [318, 336, 39],
  [344, 292, 43],
  [350, 240, 42],
  [362, 196, 32],
  [384, 172, 15],
];

/** A step: so long, and the foot so far ahead and behind. The foot on the ground goes back as fast as the body goes on. */
const STEP_S = 0.72;
const STRIDE = 21;
const PACE = (4 * STRIDE) / STEP_S;
/** One foot at a moment of its step (0 to 1): on the ground first, then lifted and brought forward. */
export function footAt(u: number): P {
  const k = ((u % 1) + 1) % 1;
  if (k < 0.5) return { x: -STRIDE + k * 4 * STRIDE, y: 0 };
  const s = (k - 0.5) * 2;
  return { x: STRIDE - 2 * STRIDE * s * s * (3 - 2 * s), y: -17 * Math.sin(Math.PI * s) };
}
/** Where it goes in its free time, in its own measure: the mat, half way, the window. */
const MAT = 0;
const PLACES = [-130, -292] as const;
type Free = "stand" | "stroll" | "look" | "sit" | "stretch";
/** What comes after `last`, by a number from 0 to 1: never the same twice, and always the mat between two walks. */
export const nextFree = (last: Free, by: number): Free => {
  const all = (["stroll", "sit", "stroll", "stretch", "sit"] as const).filter((x) => x !== last);
  return all[Math.min(all.length - 1, Math.floor(by * all.length))]!;
};

export interface Rig {
  /** Nothing is being said: it stands about, walks to the window, sits down. Off: back to the mat. `hush`: a day of mourning, it only stands. */
  idle(on: boolean, hush: boolean): void;
  /** Late: reads the watch, gets cross, shows the way. */
  phase(p: string | undefined): void;
  act(a: Act): void;
  /** A word is spoken: the mouth and the body go with it. */
  word(w: string): void;
  /** Where somebody points: -1 to 1 both ways. */
  look(x: number, y: number): void;
  hop(): void;
  rest(on: boolean): void;
  stop(): void;
}

/** What a scene has: some hands hold something. */
export function startRig(root: SVGSVGElement, scene: Scene, still: boolean): Rig {
  const parts = new Map<string, SVGElement[]>();
  for (const el of root.querySelectorAll<SVGElement>("[data-k]")) {
    const k = el.dataset.k!;
    const has = parts.get(k);
    if (has) has.push(el);
    else parts.set(k, [el]);
  }
  const set = (k: string, a: string, v: string) => {
    for (const el of parts.get(k) ?? []) el.setAttribute(a, v);
  };
  const keys = Object.keys(REST) as Key[];
  const now = new Map<Key, Spring>(keys.map((k) => [k, new Spring(REST[k], ...FEEL(k))]));
  const ears = [new Spring(0, 2.6, 0.32), new Spring(0, 2.3, 0.3)];
  const tail = TAIL.slice(1).map((_, i) => new Spring(0, 1.5 - i * 0.1, 0.42));
  const fingers = { l: new Spring(0, 3.2, 0.38), r: new Spring(0, 3.2, 0.38) };
  const g = (k: Key) => now.get(k)!.x;

  let t = 0;
  /** When this gesture and this mood began. */
  let since = 0;
  let act: Act = "wave";
  let phase: string | undefined;
  let gaze = { x: 0, y: 0, until: 0 };
  let blinkAt = 1.6;
  let glance = { x: 0, y: 0, next: 2 };
  let hopAt = -9;
  /** The mouth: openings to come, each a tenth of a second. */
  let sounds: { at: number; open: number; wide: number }[] = [];
  let spokeAt = -9;
  let beat = 0;

  // ---- Its free time, where nothing else is going on (owner, 1 Jan 2027) ----
  const roams = scene === "office" && !still;
  let idle = false;
  let hushed = false;
  let free: Free = "stand";
  let was: Free = "stand";
  let freeFrom = 0;
  let freeFor = 4;
  /** Where it is, where it goes, how fast, and how far into its step. */
  let posX = MAT;
  let goal: number = MAT;
  let speed = 0;
  let gait = 0;
  /** 1 to the left, as it is drawn; -1 to the right; between them it turns round. */
  let facing = 1;
  const walking = () => Math.abs(speed) > 4;
  const begin = (what: Free, seconds: number) => {
    free = what;
    freeFrom = t;
    freeFor = seconds;
  };
  const roam = (dt: number) => {
    const over = t - freeFrom > freeFor;
    if (!idle) {
      goal = MAT;
      if (free !== "stand" && free !== "sit") begin("stand", 4);
    } else if (free === "stroll" && Math.abs(goal - posX) < 3) {
      if (goal === MAT) begin("stand", 4 + Math.random() * 5);
      else begin("look", 4 + Math.random() * 5);
    } else if (over && free === "look") {
      // Once more to and fro now and then, else home.
      goal = Math.random() < 0.35 ? (goal === PLACES[0] ? PLACES[1] : PLACES[0]) : MAT;
      begin("stroll", 60);
    } else if (over && (free === "sit" || free === "stretch")) begin("stand", 3 + Math.random() * 4);
    else if (over && free === "stand" && !hushed) {
      const next = nextFree(was, Math.random());
      was = next;
      if (next === "stroll") goal = PLACES[Math.random() < 0.4 ? 0 : 1]!;
      begin(next, next === "sit" ? 16 + Math.random() * 14 : next === "stretch" ? 3 : 60);
    }
    // First up from the ground and turned round, then it walks.
    const way = goal - posX;
    const side = Math.abs(way) < 3 ? 1 : way < 0 ? 1 : -1;
    facing += clamp(side - facing, -dt * 6, dt * 6);
    const ready = g("sit") < 0.12 && Math.abs(side - facing) < 0.1;
    const want = ready && Math.abs(way) >= 3 ? Math.sign(way) * PACE * clamp(Math.abs(way) / 46, 0.3, 1) : 0;
    speed += clamp(want - speed, -dt * 420, dt * 420);
    if (Math.abs(way) < 3) {
      posX = goal;
      speed = 0;
    } else posX += speed * dt;
    gait = walking() ? gait + (dt / STEP_S) * (Math.abs(speed) / PACE) : 0;
  };

  // ---- What each gesture does. `p` starts at rest each time. ----
  const m = (x: number) => 400 - x;
  const hand = (p: Pose, side: Side, x: number, y: number, bend: number, a: number, turn: number, curl: [number, number, number]) => {
    // Given as for the left hand; the right one is its mirror.
    p[`${side}x`] = side === "l" ? x : m(x);
    p[`${side}y`] = y;
    p[`${side}b`] = bend;
    p[`${side}a`] = side === "l" ? a : -a;
    p[`${side}t`] = turn;
    [p[`${side}1`], p[`${side}2`], p[`${side}0`]] = curl;
  };
  const OPEN: [number, number, number] = [0, 0, 0];
  const SOFT: [number, number, number] = [0.3, 0.4, 0.3];
  const FIST: [number, number, number] = [1, 1, 1];
  const POINT: [number, number, number] = [0, 1, 1];
  const hang = (p: Pose, side: Side, k = 0) => hand(p, side, 122 + k, 341, 1, 174, -1, [0.55, 0.6, 0.5]);
  const hip = (p: Pose, side: Side) => hand(p, side, 116, 324, 1, 138, 1, FIST);
  /** The arm goes up first; then only the forearm swings about the elbow and the hand comes after it. */
  const waving = (p: Pose, side: Side, s: number) => {
    const up = ease(s, 0, 0.45);
    const swing = up * wave(s, 0.62) * 16;
    const f = dir(-34 + swing);
    hand(p, side, mix(122, 97 + f.x * FORE, up), mix(341, 288 + f.y * FORE, up), mix(1, -1, up), mix(174, -26 + swing * 1.35, up), 1, OPEN);
    p.lean += (side === "l" ? -1 : 1) * 2.2 * up;
    p.headR += (side === "l" ? -1 : 1) * 4 * up;
    p.shrug += 3 * up;
  };
  /** An open hand that goes with the words. */
  const telling = (p: Pose, side: Side, s: number, k = 1) => {
    const up = ease(s, 0.05, 0.6) * k;
    const b = beat * up;
    hand(p, side, mix(122, 74, up), mix(341, 300 - b * 20, up), mix(1, -0.35, up), mix(174, -52 + b * 16, up), 1, [0.12, 0.2, 0.05]);
  };
  const thinking = (p: Pose, side: Side) => {
    hand(p, side, 166, 282, 1, 20, 1, [0.35, 0.95, 0.4]);
    p.headR += side === "l" ? 5 : -5;
    p.gazeY -= 5;
    p.gazeX += side === "l" ? 5 : -5;
  };

  const happy = (p: Pose) => {
    p.eye = 0;
    p.arc = 1;
    p.browY = -6;
    p.browR = 6;
    p.open = Math.max(p.open, 0.75);
    p.cheek = 0.95;
  };

  const moods: Record<Act, (p: Pose, s: number) => void> = {
    wave(p, s) {
      // Twice or three times and down again, as people do; then it only stands and talks.
      if (s < 2.5) waving(p, "l", s);
      else telling(p, "l", s - 2.5, 0.8);
      hang(p, "r");
      p.browY = -4 * (1 - ease(s, 2, 3));
    },
    tell(p, s) {
      const half = Math.floor(s / 2.8) % 2 === 0;
      if (half) {
        telling(p, "l", s % 2.8);
        hang(p, "r");
      } else {
        telling(p, "r", s % 2.8);
        hang(p, "l");
      }
      p.headR += half ? -2.5 : 2.5;
      p.lean += half ? -1 : 1;
    },
    ask(p, s) {
      // Both palms open, shoulders up, head to one side.
      const k = ease(s, 0.1, 0.6);
      for (const side of ["l", "r"] as const) hand(p, side, mix(122, 66, k), mix(341, 296, k), mix(1, -0.5, k), mix(174, -62, k), 1, [0.05, 0.1, 0]);
      p.shrug = 9 * k;
      p.headR += 7 * k;
      p.browY = -9 * k;
      p.browR = 2;
      p.smile = 0.6;
    },
    think(p, s) {
      hip(p, "r");
      if (s < 2.2) {
        thinking(p, "l");
        p.smile = 0.2;
        p.browR = -4;
      } else {
        // Then it has it: one finger up.
        hand(p, "l", 68, 236, -1, -8, 1, POINT);
        p.browY = -8;
        p.headY = -4;
      }
    },
    laugh(p, s) {
      const k = ease(s, 0.9, 1.3) * (1 - ease(s, 4.2, 5));
      if (k < 0.05) return moods.tell(p, s);
      happy(p);
      const ha = Math.abs(wave(s, 0.42));
      p.shrug = 8 * ha * k;
      p.headY = -5 * k + ha * 5;
      p.headR += -6 * k;
      p.lean += -2 * k;
      p.squash = 0.02 * ha;
      hand(p, "l", 150, 330, 1, 78, 1, SOFT);
      hand(p, "r", 78, 262, -0.8, -30 + ha * 12, 1, OPEN);
    },
    eat(p, s) {
      // One hand goes round on the belly.
      hand(p, "l", 146 + Math.cos(s * 4.6) * 9, 330 + Math.sin(s * 4.6) * 8, 1, 84, 1, [0.15, 0.15, 0.2]);
      telling(p, "r", s, 0.7);
      p.headR += wave(s, 2.6) * 3;
      if (s > 1.6 && s < 3) happy(p);
    },
    rest(p, s) {
      // Stretches once, then both arms fall.
      const k = ease(s, 0.2, 0.9) * (1 - ease(s, 2.2, 2.8));
      for (const side of ["l", "r"] as const) {
        hang(p, side);
        const x = `${side}x` as const;
        p[x] = mix(p[x], side === "l" ? 62 : 338, k);
        p[`${side}y`] = mix(341, 198, k);
        p[`${side}b`] = mix(1, -1, k);
        p[`${side}a`] = mix(p[`${side}a`], side === "l" ? 8 : -8, k);
        if (k > 0.3) [p[`${side}1`], p[`${side}2`], p[`${side}0`]] = FIST;
      }
      p.headY = -6 * k;
      p.squash = -0.035 * k;
      if (k > 0.4) {
        p.eye = 0;
        p.arc = -1;
        p.open = 0.5;
        p.wide = 0.7;
      }
      p.lean += wave(s, 5) * 1.4;
    },
    sad(p) {
      p.browR = 16;
      p.browY = -2;
      p.smile = -0.4;
      p.cheek = 0.3;
      p.headY = 7;
      p.lid = 0.25;
      hand(p, "l", 168, 330, 1, 62, 1, [0.5, 0.6, 0.5]);
      hand(p, "r", 168, 334, 1, 62, 1, [0.5, 0.6, 0.5]);
    },
  };

  /** Nobody is spoken to: the arms hang, swing at the walk or lie on the knees. */
  const alone = (p: Pose) => {
    const s = t - freeFrom;
    if (walking()) {
      for (const side of ["l", "r"] as const) {
        const k = Math.sin(gait * 2 * Math.PI + (side === "l" ? 0 : Math.PI));
        hang(p, side, k * 13);
        p[`${side}y`] += Math.abs(k) * -7;
      }
      p.turn = 1;
      p.gazeX -= 5;
      return;
    }
    if (free === "sit") {
      for (const side of ["l", "r"] as const) hand(p, side, 108, 346, 1, 166, -1, [0.35, 0.45, 0.4]);
      // Looks about, and now and then the head goes to the side.
      p.headR += wave(s, 11) * 5;
      if (s % 9 > 6.5) Object.assign(p, { gazeY: -6, smile: 1.15 });
      return;
    }
    if (free === "stretch") return moods.rest(p, s);
    for (const side of ["l", "r"] as const) hang(p, side);
    if (free === "look") {
      // Out of the window, or at the room.
      p.turn = goal === PLACES[1] ? 0.75 : 0;
      p.gazeX = goal === PLACES[1] ? -8 : p.gazeX;
      p.gazeY = goal === PLACES[1] ? -4 : p.gazeY;
      if (s > 1.6) hand(p, "r", 168, 334, 1, 62, 1, [0.5, 0.6, 0.5]);
    }
  };

  /** Both hands together, again and again. */
  const clap = (p: Pose, s: number) => {
    const c = Math.abs(wave(s, 0.92)) ** 0.6 * 1.25;
    for (const side of ["l", "r"] as const) hand(p, side, 176 - c * 34, 326 - c * 6, 1, 14 - c * 10, 1, [0.05, 0.05, 0.3]);
    p.headR += wave(s, 1.84) * 4;
    p.lean += wave(s, 1.84) * 1.5;
  };

  const plays: Partial<Record<Scene, (p: Pose, s: number) => void>> = {
    late(p, s) {
      p.footTap = phase === "a" ? Math.max(0, wave(t, 0.42)) * 12 : 0;
      if (phase === "b") {
        // Shoulders up, both hands thrown open, then a shake of the head.
        const k = ease(s, 0, 0.3);
        const burst = Math.exp(-s * 1.6);
        for (const side of ["l", "r"] as const) hand(p, side, 58, 276 - beat * 22, -0.7, -56 + beat * 20, 1, [0.1, 0.15, 0]);
        Object.assign(p, { browR: -26 * k, browY: 9 * k, lid: 0.32, tilt: 13, smile: -0.7, cheek: 0.95, flush: 0.42, open: Math.max(p.open, 0.35), shrug: 10 * k, lean: 0, headY: 5 });
        p.headR = wave(s, 0.26) * 7 * burst;
        p.squash = 0.03 * burst;
        return;
      }
      if (phase === "c") {
        // The arm draws back, shoots out and the finger stabs twice.
        const back = ease(s, 0, 0.2) * (1 - ease(s, 0.2, 0.34));
        const jab = Math.max(0, wave(Math.max(0, s - 0.7), 0.8)) * (s < 2.4 ? 14 : 4);
        hand(p, "l", 36 + back * 80 + jab, 262 + back * 24, -0.5, -86, -1, POINT);
        hip(p, "r");
        Object.assign(p, { browR: -20, browY: 6, lid: 0.2, tilt: 9, smile: -0.4, flush: 0.42, open: Math.max(p.open, 0.3), lean: -4, headR: -6, gazeX: -9 });
        return;
      }
      // The wrist comes up to the eyes; the head goes down to it.
      hand(p, "r", 206, 304, 1, 82, 1, FIST);
      hip(p, "l");
      const again = s % 2.4 > 1.5;
      Object.assign(p, { headR: 7, headY: 9, gazeX: again ? -5 : 4, gazeY: again ? -3 : 11, lid: again ? 0.1 : 0.34, tilt: 3, browR: again ? 6 : -10, browY: again ? -5 : 4, smile: -0.5, cheek: 0.5, wide: 0.8 });
    },
    conf(p, s) {
      hand(p, "l", 128, 322, 1, 160, 1, [0.6, 0.7, 0.4]);
      const u = s % 9;
      if (u < 3.4) hand(p, "r", 76, 268 - beat * 26, -0.6, -40 + beat * 18, 1, [0.08, 0.12, 0]);
      else if (u < 6.2) hand(p, "r", 66, 234 + beat * 24, -1, -10 + beat * 12, 1, POINT);
      else {
        hand(p, "r", 66, 230 + beat * 26, -1, -6, 1, FIST);
        p.browR = -8;
        p.browY = -2;
      }
      p.lean += (u < 3.4 ? 2.5 : u < 6.2 ? 0 : -1.5) + beat * 1.5;
      p.headR += u < 3.4 ? 5 : u < 6.2 ? -5 : 0;
      p.gazeX += u < 3.4 ? 6 : u < 6.2 ? -6 : 0;
    },
    house(p, s) {
      hand(p, "l", 132, 338, 1, 96, 1, [0.8, 0.85, 0.6]);
      const u = s % 7;
      if (u < 3.6) hand(p, "r", 76, 270 - beat * 24, -0.6, -40 + beat * 16, 1, [0.08, 0.12, 0]);
      else hand(p, "r", 66, 236 + beat * 20, -1, -8 + beat * 10, 1, POINT);
      p.headR += u < 3.6 ? 4 : -4;
      p.lean += u < 3.6 ? 1.6 : -1;
    },
    party(p, s) {
      const u = s % 8;
      if (u < 4.6) clap(p, s);
      else for (const side of ["l", "r"] as const) waving(p, side, u - 4.6);
      if (u > 4.6) Object.assign(p, { headR: 0, lean: wave(s, 1.24) * 3 });
      happy(p);
      p.hop = u > 4.6 ? -Math.abs(wave(s, 1.24)) * 12 : 0;
    },
    birthday(p, s) {
      const u = s % 7;
      if (u < 3) clap(p, s);
      else
        for (const side of ["l", "r"] as const) {
          const up = ease(u, 3, 3.4);
          hand(p, side, mix(140, 62, up), mix(312, 204, up), mix(1, -1, up), -18 + wave(s, 0.6) * 14, 1, OPEN);
        }
      happy(p);
      p.hop = u >= 3 ? -Math.abs(wave(s, 1.1)) * 20 : 0;
      p.lean = wave(s, 2.2) * 3;
      p.headR = wave(s, 2.2) * 5;
    },
    bag(p, s) {
      hand(p, "l", 86, 332, 0.7, 180, -1, FIST);
      const u = s % 5.2;
      const up = ease(u, 0, 0.5) * (1 - ease(u, 4.4, 5));
      hand(p, "r", mix(112, 60, up), mix(318, 262, up) - beat * 8 * up, mix(0.6, -1, up), mix(40, -14, up) + wave(s, 0.7) * 5 * up, 1, [0.75, 0.8, 0.2]);
      p.headR += 4 * up;
      p.gazeX += u < 1.4 ? 9 : 0;
      p.lean += -2 + wave(s, 3.4) * 1.2;
    },
    tea(p, s) {
      hand(p, "l", 116, 350, 1, 168, -1, [0.4, 0.5, 0.4]);
      // Up to the mouth, a sip, down again, and a content breath.
      const u = s % 6.4;
      const up = ease(u, 2.2, 3) * (1 - ease(u, 4.7, 5.5));
      hand(p, "r", mix(76, 146, up), mix(302, 268, up), mix(-0.4, 1, up), mix(-4, 38, up), 1, [0.8, 0.85, 0.6]);
      p.prop = -46 * ease(u, 2.9, 3.5) * (1 - ease(u, 4.4, 4.8));
      if (up > 0.6) Object.assign(p, { eye: 0, arc: -1, open: 0.12, wide: 0.45, smile: 0.2, headR: 3, headY: 3, browY: -3 });
      else if (u > 5.2 || u < 0.7) {
        happy(p);
        p.open = 0.2;
        p.shrug = 6 * (u > 5.2 ? 1 : 0);
        p.headR = -5;
      }
    },
    calm(p, s) {
      for (const side of ["l", "r"] as const) hand(p, side, 172, side === "l" ? 352 : 340, 1, 68, 1, [0.8, 0.85, 0.7]);
      Object.assign(p, { eye: 0, arc: -1, browR: 14, smile: -0.25, open: 0, cheek: 0.3, headY: 10, gazeX: 0, gazeY: 0 });
      p.headR = 3 + wave(s, 9) * 1.2;
    },
    sleep(p, s) {
      Object.assign(p, { eye: 0, arc: -1, browY: -4, browR: 8, smile: 0.2, wide: 0.42, cheek: 0.8 });
      p.open = 0.18 + 0.16 * wave(s, 4.6);
      p.headR = wave(s, 4.6) * 1.6;
      p.headY = wave(s, 4.6) * 2;
    },
    drive(p, s) {
      // Both hands on the wheel and never still; the far one shows the way when it is late.
      const turn = wave(s, 3.7) * 6 + wave(s, 1.3) * 2;
      hand(p, "l", 222 + turn * 0.4, 318 + turn, 1, 66, 1, FIST);
      p.lb = -1;
      const hurry = act === "ask";
      const show = hurry && s % 4 < 1.8;
      hand(p, "r", show ? 74 : 122, show ? 262 : 290 - turn, show ? -0.6 : 0.5, show ? -74 : 0, show ? -1 : 1, show ? POINT : FIST);
      p.lean = hurry ? 6 : wave(s, 3.7) * 1.6;
      p.headR += turn * 0.5 + (hurry ? 3 : 0);
      p.gazeX += s % 5.2 < 3.6 ? 9 : 0;
      if (hurry) Object.assign(p, { browR: -18, browY: 6, smile: -0.3, lid: 0.12, tilt: 8, cheek: 0.9 });
    },
    fly: (p, s) => windowSeat(p, s),
    train: (p, s) => windowSeat(p, s),
  };
  const windowSeat = (p: Pose, s: number) => {
    // A wave at first, and then once in a long while.
    const u = s % 40;
    if (u < 3) waving(p, "l", u);
    else {
      hang(p, "l");
      // Looks out at what goes by.
      p.gazeX = -10 + ((s * 9) % 14);
      p.headR = -5;
    }
    if (u > 1 && u < 3) happy(p);
  };

  // ---- One moment ----
  const wanted = (): Pose => {
    const p: Pose = { ...REST };
    const s = t - since;
    // Always alive: breath, weight from one foot to the other, small looks.
    p.sway = wave(t, 7.3) * 3;
    p.lean = wave(t, 7.3, 0.04) * 1.1;
    p.shrug = 1.4 * wave(t, 3.4);
    p.headR = wave(t, 5.9) * 1.6;
    if (t > glance.next) glance = Math.abs(glance.x) > 1 ? { x: 0, y: 0, next: t + 2 + Math.random() * 3 } : { x: (Math.random() - 0.5) * 16, y: (Math.random() - 0.5) * 7, next: t + 0.5 + Math.random() * 0.7 };
    const g0 = t < gaze.until ? gaze : glance;
    p.gazeX = g0.x;
    p.gazeY = g0.y;
    if (t < gaze.until) p.headR += gaze.x * 0.5;
    // What is said.
    const speaking = t - spokeAt < 0.45;
    if (speaking) {
      sounds = sounds.filter((x) => x.at > t - 0.11);
      const is = sounds.find((x) => x.at <= t);
      p.open = is?.open ?? 0.08;
      p.wide = is?.wide ?? 1;
    }
    beat = Math.max(0, beat - 1 / 26);

    if (plays[scene]) plays[scene](p, s);
    else if (roams && (idle || walking())) alone(p);
    else moods[act](p, s);
    if (roams && free === "sit") p.sit = 1;

    // A blink, now and then two.
    if (t > blinkAt) {
      if (p.eye > 0.5) p.eye = 0;
      if (t > blinkAt + 0.11) blinkAt = t + (Math.random() < 0.18 ? 0.16 : 1.8 + Math.random() * 3.2);
    }
    // A tap: down first, then up, and soft again on the ground.
    const j = t - hopAt;
    if (j < 0.9) {
      if (j < 0.13) p.squash = 0.12;
      else if (j < 0.42) {
        p.hop = -74;
        p.squash = -0.08;
        p.browY -= 6;
      } else if (j < 0.56) p.squash = 0.09;
    }
    return p;
  };

  const step = (dt: number) => {
    t += dt;
    if (roams) roam(dt);
    const p = wanted();
    p.la = near(p.la, g("la"));
    p.ra = near(p.ra, g("ra"));
    for (const k of keys) now.get(k)!.step(p[k], dt);
    // Behind everything else: the ears by the head, the tail by the hips, the fingers by the wrist.
    const headV = now.get("headR")!.v;
    const up = now.get("headY")!.v + now.get("hop")!.v;
    ears[0]!.step(clamp(-headV * 0.16 - up * 0.1, -22, 22) + (t % 5.3 < 0.12 ? -14 : 0), dt);
    ears[1]!.step(clamp(-headV * 0.16 + up * 0.1, -22, 22) + (t % 7.9 < 0.12 ? 14 : 0), dt);
    const slow = scene === "calm" || scene === "sleep" ? 0.25 : phase === "b" ? 2 : 1;
    const push = clamp(-now.get("lean")!.v * 0.35 - now.get("sway")!.v * 0.25 + now.get("hop")!.v * 0.02, -9, 9);
    tail.forEach((s, i) => s.step(Math.sin(t * 2.1 * Math.max(0.6, slow) - i * 0.62) * (1.2 + i * 0.9) * slow + push * (0.4 + i * 0.16), dt));
    for (const side of ["l", "r"] as const) fingers[side].step(clamp(-now.get(`${side}a`)!.v * 0.05, -16, 16), dt);
  };

  // ---- Drawn ----
  const draw = () => {
    const breath = wave(t, 3.4) * 0.008;
    const sq = g("squash");
    const sit = clamp(g("sit"), 0, 1.06);
    const down = 40 * sit;
    const go = walking() ? clamp(Math.abs(speed) / PACE) : 0;
    const bob = -5 * go * Math.abs(Math.sin(gait * 2 * Math.PI));
    // A turn round: narrow for a moment, never nothing.
    const wideK = Math.abs(facing) < 0.14 ? (facing < 0 ? -0.14 : 0.14) : facing;
    set("root", "transform", `translate(${n1(posX + 200 * (1 - wideK))} ${n1(g("hop") + bob + down)}) scale(${wideK.toFixed(3)} 1)`);
    set("shadow", "transform", `translate(${n1(posX * 0.5 - 330 * 0.28 * sit)} 0) scale(${(1 + 0.28 * sit).toFixed(3)} 1)`);
    set("shadow", "opacity", String(clamp(0.17 + g("hop") * 0.0014, 0.05, 0.2)));
    set("trunk", "transform", `translate(${n1(g("sway"))} 0) rotate(${g("lean").toFixed(2)} 200 408) translate(200 440) scale(${(1 + sq * 0.7 - breath * 0.6).toFixed(4)} ${(1 - sq + breath).toFixed(4)}) translate(-200 -440)`);
    for (const [side, x, s, at] of [
      ["l", 168, -1, 0],
      ["r", 232, 1, 0.5],
    ] as const) {
      const f = footAt(gait + at);
      const fx = f.x * go;
      // The body bobs, the foot on the ground does not.
      const fy = f.y * go - bob;
      // Down on the ground the knee goes out and the sole comes to the front.
      const end = { x: mix(x + fx, 200 + s * 108, sit), y: mix(408 + fy, 378, sit) };
      const hip = { x: mix(x + g("sway"), 200 + s * 40, sit), y: mix(362, 356, sit) };
      const knee = { x: mix((hip.x + end.x) / 2, 200 + s * 80, sit), y: mix((hip.y + end.y) / 2, 372, sit) };
      set(`leg${side}`, "d", `M${n1(hip.x)} ${n1(hip.y)}Q${n1(knee.x)} ${n1(knee.y)} ${n1(end.x)} ${n1(end.y)}`);
      const shown = clamp((sit - 0.35) / 0.3);
      set(`foot${side}`, "transform", `translate(${n1(fx + s * 82 * sit)} ${n1(fy - 50 * sit)})`);
      set(`foot${side}`, "opacity", n1(1 - shown));
      set(`sole${side}`, "transform", `translate(${n1(end.x + s * 14 * sit)} ${n1(end.y - 2)}) rotate(${n1(s * 10 + wave(t, 2.6, at * 0.5) * 7 * sit)}) scale(${(0.7 + 0.3 * sit).toFixed(3)})`);
      set(`sole${side}`, "opacity", shown.toFixed(2));
    }
    set("tap", "transform", `rotate(${n1(-g("footTap"))} 258 440)`);
    set("head", "transform", `translate(${n1(g("headX"))} ${n1(g("headY") - g("shrug") * 0.25)}) rotate(${g("headR").toFixed(2)} 200 238)`);
    set("earl", "transform", `rotate(${n1(ears[0]!.x)} 132 88)`);
    set("earr", "transform", `rotate(${n1(ears[1]!.x)} 268 88)`);

    // The tail, joint by joint: each one is turned with all before it.
    if (parts.has("tail")) {
      const c: P[] = [{ x: TAIL[0]![0], y: TAIL[0]![1] }];
      let turn = 0;
      for (let i = 1; i < TAIL.length; i += 1) {
        turn += tail[i - 1]!.x;
        const dx = TAIL[i]![0] - TAIL[i - 1]![0];
        const dy = TAIL[i]![1] - TAIL[i - 1]![1];
        const co = Math.cos(turn * RAD);
        const si = Math.sin(turn * RAD);
        c.push({ x: c[i - 1]!.x + dx * co - dy * si, y: c[i - 1]!.y + dx * si + dy * co });
      }
      const edge = (s: number, from: number) =>
        c.slice(from).map((q, k) => {
          const i = k + from;
          const a = c[Math.max(0, i - 1)]!;
          const b = c[Math.min(c.length - 1, i + 1)]!;
          const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const w = TAIL[i]![2] * s;
          return { x: q.x - ((b.y - a.y) / l) * w, y: q.y + ((b.x - a.x) / l) * w };
        });
      const last = c.at(-1)!;
      const before = c.at(-2)!;
      const l = Math.hypot(last.x - before.x, last.y - before.y) || 1;
      const point = { x: last.x + ((last.x - before.x) / l) * 14, y: last.y + ((last.y - before.y) / l) * 14 };
      const through = (q: P[], move: boolean) =>
        q
          .map((b, i) => {
            if (!i) return move ? `M${n1(b.x)} ${n1(b.y)}` : `L${n1(b.x)} ${n1(b.y)}`;
            const a = q[i - 1]!;
            const z = q[i - 2] ?? a;
            const d = q[i + 1] ?? b;
            return `C${n1(a.x + (b.x - z.x) / 6)} ${n1(a.y + (b.y - z.y) / 6)} ${n1(b.x - (d.x - a.x) / 6)} ${n1(b.y - (d.y - a.y) / 6)} ${n1(b.x)} ${n1(b.y)}`;
          })
          .join("");
      set("tail", "d", `${through([...edge(1, 0), point, ...edge(-1, 0).reverse()], true)}Z`);
      const A = edge(1, 4);
      const B = edge(-1, 4).reverse();
      const end = B.at(-1)!;
      const start = A[0]!;
      const mid = c[4]!;
      const ahead = c[3]!;
      const tooth = (k: number, deep: number) => `${n1(mix(end.x, start.x, k) + (ahead.x - mid.x) * deep)} ${n1(mix(end.y, start.y, k) + (ahead.y - mid.y) * deep)}`;
      set("tip", "d", `${through([...A, point, ...B], true)}Q${tooth(0.12, 0.3)} ${tooth(0.27, -0.05)}Q${tooth(0.38, 0.42)} ${tooth(0.55, 0.02)}Q${tooth(0.7, 0.46)} ${n1(start.x)} ${n1(start.y)}Z`);
    }

    // The arms.
    for (const side of ["l", "r"] as const) {
      const s = { x: SHOULDER[side].x, y: SHOULDER[side].y - g("shrug") * 0.7 };
      const { e, w } = elbowOf(s, { x: g(`${side}x`), y: g(`${side}y`) }, g(`${side}b`), side);
      const a = sides(s, e, w, 0);
      const f = sides(s, e, w, 0.56);
      set(`${side}arm`, "d", a.fill);
      set(`${side}arm-a`, "d", a.a);
      set(`${side}arm-b`, "d", a.b);
      set(`${side}fore`, "d", f.fill);
      set(`${side}fore-a`, "d", f.a);
      set(`${side}fore-b`, "d", f.b);
      // The line around the arm begins only outside the body: the shoulder has no edge.
      const far = { x: mix(s.x, e.x, 1.05), y: mix(s.y, e.y, 1.05) };
      for (const [k, v] of [
        ["x1", s.x],
        ["y1", s.y],
        ["x2", far.x],
        ["y2", far.y],
      ] as const)
        set(`${side}edge`, k, n1(v));

      const angle = g(`${side}a`);
      const u = dir(angle);
      const palm = { x: w.x + u.x * 15, y: w.y + u.y * 15 };
      const turn = g(`${side}t`) * (side === "l" ? 1 : -1);
      const lag = fingers[side].x;
      set(`${side}palm`, "cx", n1(palm.x));
      set(`${side}palm`, "cy", n1(palm.y));
      const open = 1 - g(`${side}2`);
      ([
        ["f1", 21, g(`${side}1`), 45],
        ["f2", -2, g(`${side}2`), 47],
        ["f3", -25, g(`${side}2`), 43],
        ["f0", 74, g(`${side}0`), 35],
      ] as const).forEach(([k, out, curl, long]) => {
        const c = clamp(curl, -0.1, 1.1);
        const d = dir(angle + out * turn * (1 - c * 0.35) + lag * (1 - c));
        const tip = mix(long, k === "f0" ? 21 : 22, c);
        set(`${side}${k}`, "x1", n1(palm.x + d.x * 7));
        set(`${side}${k}`, "y1", n1(palm.y + d.y * 7));
        set(`${side}${k}`, "x2", n1(palm.x + d.x * tip));
        set(`${side}${k}`, "y2", n1(palm.y + d.y * tip));
      });
      // On the belly the palm is not seen.
      const facing = clamp(open * clamp(g(`${side}t`)) * clamp((Math.abs(palm.x - 200) - 66) / 14));
      set(`${side}pad`, "cx", n1(palm.x));
      set(`${side}pad`, "cy", n1(palm.y));
      set(`${side}pad`, "opacity", (facing * 0.6).toFixed(2));
      // Knuckles, when it is closed.
      const across = { x: -u.y, y: u.x };
      set(`${side}knuckle`, "d", [-7, 6].map((o) => `M${n1(palm.x + across.x * o + u.x * 11)} ${n1(palm.y + across.y * o + u.y * 11)}l${n1(u.x * 10)} ${n1(u.y * 10)}`).join(""));
      set(`${side}knuckle`, "opacity", clamp((g(`${side}2`) - 0.6) * 3 * clamp(g(`${side}1`) + 0.3)).toFixed(2));
      set(`${side}hold`, "transform", `translate(${n1(palm.x + u.x * 4)} ${n1(palm.y + u.y * 4)}) rotate(${n1(angle)})`);
      set(`${side}level`, "transform", `translate(${n1(palm.x)} ${n1(palm.y)}) rotate(${n1(g("prop"))})`);
      set(`${side}hang`, "transform", `translate(${n1(palm.x)} ${n1(palm.y)}) rotate(${n1((angle - 180 * Math.sign(angle || 1)) * 0.5 + wave(t, 1.9) * 1.5)})`);
      const along = angleOf(e, w);
      set(`${side}wrist`, "transform", `translate(${n1(w.x)} ${n1(w.y)}) rotate(${n1(along)})`);
    }

    // The face.
    set("face", "transform", `translate(${n1(-17 * g("turn"))} 0)`);
    const eye = clamp(g("eye"));
    const shut = eye < 0.2;
    set("look", "transform", `translate(${n1(clamp(g("gazeX"), -11, 11))} ${n1(clamp(g("gazeY"), -9, 10))})`);
    set("look", "opacity", shut ? "0" : "1");
    for (const [k, x] of [
      ["eyel", 160],
      ["eyer", 240],
    ] as const)
      set(k, "transform", `translate(${x} 160) scale(1 ${Math.max(0.12, eye).toFixed(3)}) translate(${-x} -160)`);
    set("lash", "opacity", shut ? "1" : "0");
    const bow = (g("arc") >= 0 ? -1 : 1) * 24;
    set("lash", "d", [160, 240].map((x) => `M${x - 17} ${bow < 0 ? 168 : 162}q17 ${bow} 34 0`).join(""));
    const cut = g("lid");
    const tilt = g("tilt");
    set(
      "lid",
      "d",
      [160, 240]
        .map((x, i) => {
          const s = i ? 1 : -1;
          const top = (cut < 0.03 ? 110 : 134) + cut * 46;
          return `M${x - 40} 215H${x + 40}V${n1(top - s * tilt * 1.4)}L${x - 40} ${n1(top + s * tilt * 1.4)}Z`;
        })
        .join(""),
    );
    const by = 116 + g("browY");
    set("browl", "transform", `translate(0 ${n1(by)}) rotate(${n1(-g("browR"))} 160 0)`);
    set("browr", "transform", `translate(0 ${n1(by)}) rotate(${n1(g("browR"))} 240 0)`);
    const open = clamp(g("open"), 0, 1.1);
    const smile = g("smile");
    const wide = 30 * clamp(g("wide"), 0.3, 1.25) * (1 - 0.35 * clamp(0.15 - open, 0, 0.15) / 0.15);
    const my = 201 - smile * 2;
    const topY = my + smile * 13 * (1 - open * 0.45);
    const low = topY + open * 52;
    const mouth = `M${n1(200 - wide)} ${n1(my)}Q200 ${n1(topY)} ${n1(200 + wide)} ${n1(my)}C${n1(200 + wide * 0.98)} ${n1(mix(my, low, 0.72))} ${n1(200 + wide * 0.55)} ${n1(low * 0.75 + my * 0.25 + open * 9)} 200 ${n1(low * 0.75 + my * 0.25 + open * 9)}S${n1(200 - wide * 0.98)} ${n1(mix(my, low, 0.72))} ${n1(200 - wide)} ${n1(my)}Z`;
    const speaks = open > 0.06;
    set("mouth", "d", mouth);
    set("mouth", "opacity", speaks ? "1" : "0");
    set("tongue", "cy", n1(my + open * 42 + 9));
    set("tongue", "rx", n1(wide * 0.62));
    set("tongue", "opacity", speaks ? "1" : "0");
    set("lips", "d", `M${n1(200 - wide * 0.8)} ${n1(my + 2)}Q200 ${n1(my + 2 + smile * 16)} ${n1(200 + wide * 0.8)} ${n1(my + 2)}`);
    set("lips", "opacity", speaks ? "0" : "1");
    set("cheek", "opacity", clamp(g("cheek")).toFixed(2));
    set("flush", "opacity", clamp(g("flush")).toFixed(2));
  };

  // ---- Time ----
  let frame = 0;
  let last = 0;
  let resting = false;
  const run = (ms: number) => {
    // A pause of the page is no time at all for it.
    const dt = Math.min(0.05, last ? (ms - last) / 1000 : 0.016);
    last = ms;
    const n = Math.max(1, Math.ceil(dt / 0.009));
    for (let i = 0; i < n; i += 1) step(dt / n);
    draw();
    frame = requestAnimationFrame(run);
  };
  const go = () => {
    if (!frame && !still && !resting) {
      last = 0;
      frame = requestAnimationFrame(run);
    }
  };
  const halt = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  /** Stands as it should at once; also the only picture where motion is not wanted. */
  const settle = (seconds: number) => {
    const from = since;
    for (let i = 0; i < seconds * 100; i += 1) step(0.01);
    since = from;
    draw();
  };
  settle(still ? 1.2 : 0.4);
  if (!still) since = t;
  go();

  return {
    phase(p) {
      if (p === phase) return;
      phase = p;
      since = t;
      if (still) settle(1.2);
    },
    idle(on, hush) {
      hushed = hush;
      if (on === idle) return;
      idle = on;
      if (on && free === "stand") begin("stand", 2.5 + Math.random() * 3);
    },
    act(a) {
      act = a;
      if (!plays[scene]) since = t;
      if (still) settle(1.2);
    },
    word(w) {
      if (still) return;
      spokeAt = t;
      // One opening for each vowel: wide for "ee", round for "oo", large for "aa".
      const vowels = w.match(/[aeiouഅആഇഈഉഊഎഏഐഒഓഔാ-ൌ]|[ക-ഹ](?![ാ-്])/gi) ?? ["a"];
      const each = Math.min(0.1, 0.24 / vowels.length);
      sounds = vowels.slice(0, 5).flatMap((v, i) => {
        const o = /[aആഅാ]/i.test(v) ? [0.8, 1] : /[oഒഓഔൊോൌ]/i.test(v) ? [0.6, 0.62] : /[uഉഊുൂ]/i.test(v) ? [0.34, 0.45] : /[iഇഈിീ]/i.test(v) ? [0.3, 1.12] : [0.5, 0.95];
        return [
          { at: t + i * each * 1.9, open: o[0]!, wide: o[1]! },
          { at: t + i * each * 1.9 + each, open: 0.1, wide: 0.95 },
        ];
      });
      spokeAt = t + sounds.length * each * 0.95 - 0.2;
      // The longer words are the ones the hands and the head go with.
      if (w.length > 4) {
        beat = 1;
        now.get("headY")!.v += 26;
      }
    },
    look(x, y) {
      gaze = { x: x * 11, y: y * 9, until: t + 2.5 };
    },
    hop() {
      hopAt = t;
    },
    rest(on) {
      resting = on;
      if (on) halt();
      else go();
    },
    stop: halt,
  };
}
