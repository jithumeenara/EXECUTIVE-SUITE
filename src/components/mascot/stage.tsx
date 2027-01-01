"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Rig } from "./rig";
import { Icon } from "@/components/ui/icons";
import type { MascotView } from "@/lib/mascot";
import "@/app/mascot.css";

/** One word after another, while the mouth moves. */
const WORD_MS = 190;
/** So long a line stays; after a few rounds it says less often. */
const LINE_MS = 4600;
const LATE_MS = 2900;
const CALM_MS = 10_000;
const ROUNDS = 3;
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
  const [answer, setAnswer] = useState<{ n: number; text: string; clip: string | null } | null>(null);
  /** So many words are shown; at first the whole line, as the server wrote it. */
  const [words, setWords] = useState(Number.POSITIVE_INFINITY);
  const canSpeak = view.tapClips.some(Boolean) || (view.aloud && view.clips.some(Boolean));
  const aloud = useSyncExternalStore(voice.subscribe, voice.on, () => false) && canSpeak;
  /** One player for all: a phone lets it speak by itself only after a touch started it once. */
  const player = useRef<HTMLAudioElement | null>(null);

  const { scene, dark, hurry, km } = view;
  const text = answer?.text ?? view.lines[step % view.lines.length] ?? "";
  const parts = text.split(" ");
  const many = parts.length;
  const talking = words < many;
  // Each line is said once and then only written; a tap is always answered aloud.
  const clip = !aloud ? null : answer ? answer.clip : view.aloud ? (view.clips[step % view.lines.length] ?? null) : null;
  const said = useRef(new Set<string>());

  // Another scene starts from its first line.
  const [was, setWas] = useState(scene);
  if (was !== scene) {
    setWas(scene);
    setStep(0);
    setAnswer(null);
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
    const say = () => setSeen(inView && !document.hidden);
    const io = new IntersectionObserver(([e]) => {
      inView = !!e?.isIntersecting;
      say();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", say);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", say);
    };
  }, []);

  // The body goes with what is said. A joke somebody tapped for is told laughing.
  const phase = scene === "late" ? PHASES[step % PHASES.length] : undefined;
  const act = answer ? "laugh" : hurry ? "ask" : (view.acts[step % view.acts.length] ?? "tell");
  useEffect(() => rig.current?.rest(!seen), [seen, drawn]);
  useEffect(() => rig.current?.phase(phase), [phase, drawn]);
  useEffect(() => rig.current?.act(act), [act, step, answer, drawn]);
  useEffect(() => {
    if (talking && seen) rig.current?.word(parts[words - 1] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, talking, seen]);

  // Word by word, as long as the voice needs for it; the next line when this one was read and said.
  const key = `${scene} ${step} ${answer?.n ?? ""}`;
  useEffect(() => {
    if (!seen) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let n = still ? many : 1;
    let typing: ReturnType<typeof setInterval> | undefined;
    let next: ReturnType<typeof setTimeout> | undefined;
    const start = requestAnimationFrame(() => setWords(n));
    const long = step >= view.lines.length * ROUNDS;
    const read = scene === "late" && !long ? LATE_MS : long || still ? CALM_MS : LINE_MS;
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
      if (view.lines.length > 1 || answer)
        next = setTimeout(() => {
          setAnswer(null);
          if (!answer) setStep((s) => s + 1);
        }, Math.max(length ? length + 1100 : read, many * pace + (length ? 700 : 1600)));
    };
    const sound = clip && (answer || !said.current.has(clip)) ? clip : null;
    if (!sound) begin();
    const p = sound ? (player.current ??= new Audio()) : null;
    const wait = p ? setTimeout(() => begin(), START_MS) : undefined;
    const plays = () => {
      said.current.add(sound!);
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
        if (e instanceof DOMException && e.name === "NotAllowedError") document.addEventListener("click", touched, { once: true });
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
  }, [key, seen, aloud]);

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
      setAnswer(null);
      setStep(0);
    }
    window.dispatchEvent(new Event("es-mascot-voice"));
  };

  return (
    <div ref={box} className="mascot" data-scene={scene} data-rest={seen ? undefined : ""} data-talk={talking ? "" : undefined} data-p={phase}>
      <span ref={art} className="mascot-art" aria-hidden="true" dangerouslySetInnerHTML={drawing} />
      {/* Read once and whole by a screen reader; the bubble below is the same, bit by bit. */}
      <p className="sr-only">{view.lines.join(" ")}</p>
      {view.taps.length ? <button type="button" className="mascot-tap" aria-label={names.name} onClick={tap} /> : null}
      {text ? (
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
