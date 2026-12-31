"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/icons";
import { useLocale, useT } from "@/i18n/client";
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
const voices = {
  subscribe(changed: () => void) {
    window.addEventListener("es-mascot-voice", changed);
    window.speechSynthesis?.addEventListener?.("voiceschanged", changed);
    return () => {
      window.removeEventListener("es-mascot-voice", changed);
      window.speechSynthesis?.removeEventListener?.("voiceschanged", changed);
    };
  },
  find(locale: string): SpeechSynthesisVoice | undefined {
    try {
      // Only a voice of the device itself: the others send the words to a company to be read.
      const all = (window.speechSynthesis?.getVoices() ?? []).filter((v) => v.localService);
      return all.find((v) => v.lang.replace("_", "-").toLowerCase() === `${locale}-in`) ?? all.find((v) => v.lang.toLowerCase().startsWith(locale));
    } catch {
      return undefined;
    }
  },
  on() {
    try {
      return localStorage.getItem(VOICE_KEY) === "1";
    } catch {
      return false;
    }
  },
};
const quiet = () => {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* No voice on this device. */
  }
};

/**
 * The mascot on the dashboard. The server says what it does and says (src/lib/mascot.ts); here it
 * moves, talks word by word, follows the finger with its eyes and answers a tap. The drawing comes
 * after the page, and everything rests while it is not seen.
 */
export function MascotStage({ view }: { view: MascotView }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLSpanElement>(null);
  const [svg, setSvg] = useState("");
  const [seen, setSeen] = useState(true);
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<{ n: number; text: string } | null>(null);
  /** So many words are shown; at first the whole line, as the server wrote it. */
  const [words, setWords] = useState(Number.POSITIVE_INFINITY);
  const canSpeak = useSyncExternalStore(voices.subscribe, () => !!voices.find(locale), () => false);
  const aloud = useSyncExternalStore(voices.subscribe, voices.on, () => false) && canSpeak;

  const { scene, dark, hurry, km } = view;
  const text = answer?.text ?? view.lines[step % view.lines.length] ?? "";
  const parts = text.split(" ");
  const many = parts.length;
  const talking = words < many;

  // Another scene starts from its first line.
  const [was, setWas] = useState(scene);
  if (was !== scene) {
    setWas(scene);
    setStep(0);
    setAnswer(null);
  }

  useEffect(() => {
    let here = true;
    import("./art").then(
      (m) => here && setSvg(m.mascotArt(scene, { dark, hurry, km })),
      // Without the drawing the words still stand there.
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [scene, dark, hurry, km]);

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

  // Word by word; the next line when this one was read.
  const key = `${scene} ${step} ${answer?.n ?? ""}`;
  useEffect(() => {
    if (!seen) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let n = still ? many : 1;
    const start = requestAnimationFrame(() => setWords(n));
    const typing = still
      ? undefined
      : setInterval(() => {
          n += 1;
          setWords(n);
          if (n >= many) clearInterval(typing);
        }, WORD_MS);
    const long = step >= view.lines.length * ROUNDS;
    const read = scene === "late" && !long ? LATE_MS : long || still ? CALM_MS : LINE_MS;
    const next =
      view.lines.length > 1 || answer
        ? setTimeout(() => {
            setAnswer(null);
            if (!answer) setStep((s) => s + 1);
          }, Math.max(read, many * WORD_MS + 1600))
        : undefined;
    return () => {
      cancelAnimationFrame(start);
      clearInterval(typing);
      clearTimeout(next);
    };
    // The words themselves may change in between (a minute more); that starts nothing anew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, seen]);

  useEffect(() => {
    if (!aloud || !seen || (!answer && !view.aloud)) return;
    try {
      const say = new SpeechSynthesisUtterance(text);
      const voice = voices.find(locale);
      if (voice) say.voice = voice;
      say.lang = voice?.lang ?? locale;
      say.pitch = 1.35;
      say.rate = scene === "late" ? 1.15 : 1;
      quiet();
      window.speechSynthesis.speak(say);
    } catch {
      /* No voice on this device: the words are written anyway. */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, aloud, seen]);
  useEffect(() => quiet, []);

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
    if (!svg || !seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const look = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const eyes = art.current?.querySelector<SVGGElement>(".cb-look");
        const b = box.current?.getBoundingClientRect();
        if (!eyes || !b) return;
        const x = e.clientX - (b.left + b.width * 0.68);
        const y = e.clientY - (b.top + b.height * 0.45);
        const far = Math.hypot(x, y) || 1;
        const k = Math.min(9, far / 18);
        eyes.style.transform = `translate(${((x / far) * k).toFixed(1)}px, ${((y / far) * k * 0.8).toFixed(1)}px)`;
      });
    };
    document.addEventListener("pointermove", look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", look);
    };
  }, [svg, seen]);

  const taps = useRef(0);
  const tap = () => {
    const say = view.taps[taps.current % Math.max(1, view.taps.length)];
    if (!say) return;
    taps.current += 1;
    setAnswer({ n: taps.current, text: say });
    const who = art.current?.querySelector("#cb-who");
    if (who && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      who.animate(
        [{ transform: "none" }, { transform: "translateY(6px) scale(1.03, .95)", offset: 0.18 }, { transform: "translateY(-30px) scale(.98, 1.03)", offset: 0.52 }, { transform: "translateY(3px) scale(1.02, .97)", offset: 0.82 }, { transform: "none" }],
        { duration: 560, easing: "cubic-bezier(.3, .9, .4, 1)" },
      );
  };
  const switchVoice = () => {
    try {
      localStorage.setItem(VOICE_KEY, aloud ? "0" : "1");
    } catch {
      /* Private mode: nothing is kept. */
    }
    if (aloud) quiet();
    window.dispatchEvent(new Event("es-mascot-voice"));
  };

  return (
    <div ref={box} className="mascot" data-scene={scene} data-rest={seen ? undefined : ""} data-talk={talking ? "" : undefined} data-p={scene === "late" ? PHASES[step % PHASES.length] : undefined}>
      <span ref={art} className="mascot-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      {/* Read once and whole by a screen reader; the bubble below is the same, bit by bit. */}
      <p className="sr-only">{view.lines.join(" ")}</p>
      {view.taps.length ? <button type="button" className="mascot-tap" aria-label={t.mascot.name} onClick={tap} /> : null}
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
        <button type="button" className="mascot-voice" aria-pressed={aloud} aria-label={t.mascot.voice} onClick={switchVoice}>
          <Icon name={aloud ? "sound" : "soundOff"} />
        </button>
      ) : null}
    </div>
  );
}
