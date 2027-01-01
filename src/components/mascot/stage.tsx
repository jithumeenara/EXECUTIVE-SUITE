"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Rig } from "./rig";
import { Icon } from "@/components/ui/icons";
import type { MascotView } from "@/lib/mascot";
import { AWAY_MS, newFrom, turnOf } from "@/lib/mascot-turns";
import "@/app/mascot.css";

/** One word after another, while the mouth moves. */
const WORD_MS = 190;
/** So long a line stays, then the bubble goes and it is silent (src/lib/mascot-turns.ts). */
const LINE_MS = 5200;
const LATE_MS = 2900;
/** Before it speaks it comes back from the window. */
const HOME_MS = 3200;
/** Late: it reads the watch, gets cross, shows the way. */
const PHASES = ["a", "b", "c"] as const;

/** Longer than this: smaller letters, so that the face stays free. */
const LONG = 40;

const VOICE_KEY = "es.mascot.voice";
const voice = {
  subscribe(changed: () => void) {
    window.addEventListener("es-mascot-voice", changed);
    return () => window.removeEventListener("es-mascot-voice", changed);
  },
  on() {
    try {
      return localStorage.getItem(VOICE_KEY) === "1";
    } catch {
      return false;
    }
  },
};
/** The recording has to start within this, or the words go on without it. */
const START_MS = 1500;

/**
 * The mascot on the dashboard. The server says what it does and says (src/lib/mascot.ts); here it
 * moves, talks word by word, follows the finger with its eyes and answers a tap. The drawing comes
 * after the page, and everything rests while it is not seen.
 */
export function MascotStage({ view, names }: { view: MascotView; /** From the server: no other login's browser has them. */ names: { name: string; voice: string } }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLSpanElement>(null);
  const rig = useRef<Rig | null>(null);
  const [drawn, setDrawn] = useState<{ svg: string; scene: MascotView["scene"]; rig: typeof import("./rig") } | null>(null);
  const [seen, setSeen] = useState(true);
  const [step, setStep] = useState(0);
  /** The line was said and read: nothing is written until the next one. */
  const [quiet, setQuiet] = useState(false);
  /** One more each time it starts again from a line, even from the one it is at. */
  const [round, setRound] = useState(0);
  /** What it knew before somebody was away for long: nothing of it is said any more. */
  const [old, setOld] = useState<MascotView | null>(null);
  const [answer, setAnswer] = useState<{ n: number; text: string; clip: string | null } | null>(null);
  /** So many words are shown; at first the whole line, as the server wrote it. */
  const [words, setWords] = useState(Number.POSITIVE_INFINITY);
  const canSpeak = view.tapClips.some(Boolean) || (view.aloud && view.clips.some(Boolean));
  const aloud = useSyncExternalStore(voice.subscribe, voice.on, () => false) && canSpeak;
  /** One player for all: a phone lets it speak by itself only after a touch started it once. */
  const player = useRef<HTMLAudioElement | null>(null);

  const again = (from: number) => {
    setStep(from);
    setQuiet(false);
    setAnswer(null);
    setRound((r) => r + 1);
  };

  const { scene, dark, hurry, km } = view;
  const turn = turnOf(step, view.main, view.lines.length, scene === "late");
  const text = answer?.text ?? view.lines[turn.line] ?? "";
  const parts = text.split(" ");
  const many = parts.length;
  const talking = words < many;
  // Each line is said once and then only written; a tap is always answered aloud.
  const clip = !aloud || old ? null : answer ? answer.clip : view.aloud ? (view.clips[turn.line] ?? null) : null;
  const said = useRef(new Set<string>());
  /** The browser lets nothing be heard before the first touch of the page: what matters is said then. */
  const owed = useRef(false);
  /** Since when nobody sees it. */
  const gone = useRef<number | null>(null);
  const shown = useRef(view);
  useEffect(() => {
    shown.current = view;
  }, [view]);

  // Another scene starts from its first line; in the same one only what is new is said, and at once.
  // Late says another number each minute: that is no news.
  // A greeting of another hour is none either.
  const main = view.lines.slice(0, view.main).map((l, i) => (view.acts[i] === "wave" ? "" : l));
  const [was, setWas] = useState({ scene, main });
  if (was.scene !== scene || was.main.join("\n") !== main.join("\n")) {
    const from = was.scene !== scene ? 0 : scene === "late" ? null : newFrom(was.main, main);
    setWas({ scene, main });
    // Back to what is new, never on to it: nothing that matters is left out.
    if (from !== null && from <= step) again(from);
  }
  // Back after a while: silent until the server has said how things stand now.
  if (old && old !== view) {
    setOld(null);
    again(0);
  }

  useEffect(() => {
    let here = true;
    Promise.all([import("./art"), import("./rig")]).then(
      ([a, r]) => here && setDrawn({ svg: a.mascotArt(scene, { dark, hurry, km }), scene, rig: r }),
      // Without the drawing the words still stand there.
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [scene, dark, hurry, km]);

  // The skeleton takes the drawing over before it is seen.
  useLayoutEffect(() => {
    const el = art.current?.querySelector("svg");
    if (!drawn || !el) return;
    const r = drawn.rig.startRig(el, drawn.scene, matchMedia("(prefers-reduced-motion: reduce)").matches);
    rig.current = r;
    return () => {
      r.stop();
      rig.current = null;
    };
  }, [drawn]);

  // Out of sight, or in another tab: everything rests.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let inView = true;
    const say = () => {
      const here = inView && !document.hidden;
      // Scrolled away is not gone; the screen off or another page is.
      if (document.hidden) gone.current ??= Date.now();
      else {
        if (gone.current !== null && Date.now() - gone.current >= AWAY_MS) {
          said.current.clear();
          setAnswer(null);
          setQuiet(true);
          setOld(shown.current);
          router.refresh();
        }
        gone.current = null;
      }
      setSeen(here);
    };
    say();
    const io = new IntersectionObserver(([e]) => {
      inView = !!e?.isIntersecting;
      say();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", say);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", say);
      // Another page of the app: this one is kept, and comes back as it was.
      gone.current ??= Date.now();
    };
  }, [router]);

  // The body goes with what is said. A joke somebody tapped for is told laughing.
  const phase = scene === "late" ? (quiet ? PHASES[0] : PHASES[turn.line % PHASES.length]) : undefined;
  const act = answer ? "laugh" : hurry ? "ask" : (view.acts[turn.line] ?? "tell");
  useEffect(() => rig.current?.rest(!seen), [seen, drawn]);
  useEffect(() => rig.current?.phase(phase), [phase, drawn]);
  useEffect(() => rig.current?.act(act), [act, step, answer, drawn]);
  useEffect(() => rig.current?.idle(quiet && !answer, view.hush), [quiet, answer, drawn, seen, view.hush]);
  useEffect(() => {
    if (talking && seen && !quiet) rig.current?.word(parts[words - 1] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, talking, seen, quiet]);

  useEffect(() => {
    if (!seen || !quiet || !aloud) return;
    const touched = () => {
      if (!owed.current || !voice.on()) return;
      owed.current = false;
      setStep(0);
      setQuiet(false);
      setRound((r) => r + 1);
    };
    document.addEventListener("click", touched);
    return () => document.removeEventListener("click", touched);
  }, [seen, quiet, aloud]);

  // Silent: the next line comes only after the page was looked at for so long without a break.
  const gap = turn.gap;
  useEffect(() => {
    if (!seen || !quiet || answer) return;
    const home = setTimeout(() => rig.current?.idle(false, false), Math.max(0, gap - HOME_MS));
    const next = setTimeout(() => {
      setStep((s) => s + 1);
      setQuiet(false);
    }, gap);
    return () => {
      clearTimeout(home);
      clearTimeout(next);
    };
  }, [seen, quiet, answer, gap, step]);

  // Word by word, as long as the voice needs for it; then it is silent.
  const key = `${scene} ${round} ${step} ${answer?.n ?? ""}`;
  const speaks = !!answer || !quiet;
  useEffect(() => {
    if (!seen || !speaks) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let n = still ? many : 1;
    let typing: ReturnType<typeof setInterval> | undefined;
    let next: ReturnType<typeof setTimeout> | undefined;
    const start = requestAnimationFrame(() => setWords(n));
    const read = scene === "late" ? LATE_MS : LINE_MS;
    let begun = false;
    let over = false;
    /** `length` of the recording, when there is one that plays. */
    const begin = (length = 0) => {
      if (begun) return;
      begun = true;
      const pace = length ? Math.min(700, Math.max(90, (length * 0.92) / many)) : WORD_MS;
      if (!still && many > 1)
        typing = setInterval(() => {
          n += 1;
          setWords(n);
          if (n >= many) clearInterval(typing);
        }, pace);
      next = setTimeout(() => {
        // A line that a tap broke off is said after the answer.
        if (answer) setAnswer(null);
        else setQuiet(true);
      }, Math.max(length ? length + 1100 : read, many * pace + (length ? 700 : 1600)));
    };
    const sound = clip && (answer || !said.current.has(clip)) ? clip : null;
    if (!sound) begin();
    const p = sound ? (player.current ??= new Audio()) : null;
    const wait = p ? setTimeout(() => begin(), START_MS) : undefined;
    const plays = () => {
      said.current.add(sound!);
      if (!answer) owed.current = false;
      begin(p && Number.isFinite(p.duration) ? p.duration * 1000 : 0);
    };
    // Not allowed before the first touch of the page: said then, if the line still stands there.
    const touched = () => void p?.play().catch(() => undefined);
    if (p) {
      p.addEventListener("playing", plays, { once: true });
      p.src = sound!;
      p.play().catch((e: unknown) => {
        if (over) return;
        begin();
        if (!(e instanceof DOMException && e.name === "NotAllowedError")) return;
        owed.current = true;
        document.addEventListener("click", touched, { once: true });
      });
    }
    return () => {
      // Stopping the player answers "not played": nothing may begin after that.
      begun = over = true;
      cancelAnimationFrame(start);
      clearInterval(typing);
      clearTimeout(next);
      clearTimeout(wait);
      document.removeEventListener("click", touched);
      p?.removeEventListener("playing", plays);
      p?.pause();
    };
    // The words themselves may change in between (a minute more); that starts nothing anew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, seen, aloud, speaks]);

  // What it says is over after a while: read again then, or when somebody looks again. Each answer of the
  // server is a new view and starts its own time, measured on this device's clock from when it came.
  // Two clocks: one stands still while a phone sleeps, the other may be set anew.
  const came = useRef({ up: 0, day: 0 });
  useEffect(() => {
    came.current = { up: performance.now(), day: Date.now() };
  }, [view]);
  useEffect(() => {
    if (!seen) return;
    const timer = setTimeout(() => router.refresh(), Math.max(1000, view.wait - Math.max(performance.now() - came.current.up, Date.now() - came.current.day) + 1000));
    return () => clearTimeout(timer);
  }, [view, seen, router]);

  // Its eyes follow the finger or the mouse.
  useEffect(() => {
    if (!drawn || !seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const look = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const b = box.current?.getBoundingClientRect();
        if (!b) return;
        const x = e.clientX - (b.left + b.width * 0.68);
        const y = e.clientY - (b.top + b.height * 0.45);
        const far = Math.hypot(x, y) || 1;
        const k = Math.min(1, far / 160);
        rig.current?.look((x / far) * k, (y / far) * k);
      });
    };
    document.addEventListener("pointermove", look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", look);
    };
  }, [drawn, seen]);

  // The same object while the drawing is the same: React then leaves it as the skeleton moved it.
  const drawing = useMemo(() => ({ __html: drawn?.svg ?? "" }), [drawn]);

  const taps = useRef(0);
  const tap = () => {
    const at = taps.current % Math.max(1, view.taps.length);
    const say = view.taps[at];
    if (!say) return;
    taps.current += 1;
    setAnswer({ n: taps.current, text: say, clip: view.tapClips[at] ?? null });
    rig.current?.hop();
  };
  const switchVoice = () => {
    try {
      localStorage.setItem(VOICE_KEY, aloud ? "0" : "1");
    } catch {
      /* Private mode: nothing is kept. */
    }
    // Switched on: it tells the day from its first line, so that somebody hears it at once.
    if (!aloud) {
      said.current.clear();
      again(0);
    }
    window.dispatchEvent(new Event("es-mascot-voice"));
  };

  return (
    <div ref={box} className="mascot" data-scene={scene} data-rest={seen ? undefined : ""} data-quiet={speaks ? undefined : ""} data-talk={talking && speaks ? "" : undefined} data-p={phase}>
      <span ref={art} className="mascot-art" aria-hidden="true" dangerouslySetInnerHTML={drawing} />
      {/* Read once and whole by a screen reader; the bubble below is the same, bit by bit. */}
      <p className="sr-only">{view.lines.join(" ")}</p>
      {view.taps.length ? <button type="button" className="mascot-tap" aria-label={names.name} onClick={tap} /> : null}
      {text && speaks ? (
        <span key={key} className="mascot-say" data-long={text.length > LONG ? "" : undefined} aria-hidden="true">
          {parts.map((w, i) => (
            <Fragment key={i}>
              {i ? " " : ""}
              <i data-on={i < words ? "" : undefined}>{w}</i>
            </Fragment>
          ))}
        </span>
      ) : null}
      {canSpeak ? (
        <button type="button" className="mascot-voice" aria-pressed={aloud} aria-label={names.voice} onClick={switchVoice}>
          <Icon name={aloud ? "sound" : "soundOff"} />
        </button>
      ) : null}
    </div>
  );
}
