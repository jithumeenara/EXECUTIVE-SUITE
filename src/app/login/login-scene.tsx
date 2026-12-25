import type { CSSProperties } from "react";

/** Two journeys across the picture: the line, its stops, and how long one trip takes. */
const WAYS = [
  { d: "M-20 690C110 690 170 620 290 630S500 650 610 560 760 270 900 270 1080 380 1240 300", stops: [[290, 630], [610, 560], [900, 270]], secs: 26, on: 4 },
  { d: "M-20 190C100 130 210 200 330 150S520 70 680 120 850 330 990 560 1140 640 1240 620", stops: [[330, 150], [680, 120], [990, 560]], secs: 32, on: 17 },
] as const;

/**
 * Behind the sign-in: a soft sky whose colours drift, and two journeys with their stops. It is drawn
 * by the page itself (no picture, no script) and stands there before anything else has loaded. Only
 * transforms move. Decoration: hidden from screen readers.
 */
export function LoginScene() {
  return (
    <div className="ls" aria-hidden="true">
      <i className="ls-glow is-a" />
      <i className="ls-glow is-b" />
      <i className="ls-glow is-c" />
      <svg viewBox="0 0 1200 760" preserveAspectRatio="xMidYMid slice" focusable="false">
        {WAYS.map((w) => (
          <g key={w.d}>
            <path className="ls-way" d={w.d} />
            {w.stops.map(([x, y], i) => (
              <g key={x} className="ls-stop" style={{ "--n": i } as CSSProperties}>
                <circle className="ls-ring" cx={x} cy={y} r="13" />
                <circle cx={x} cy={y} r="5.5" />
              </g>
            ))}
            <circle className="ls-go" r="6" style={{ offsetPath: `path("${w.d}")`, "--d": `${w.secs}s`, "--on": `-${w.on}s` } as CSSProperties} />
          </g>
        ))}
      </svg>
    </div>
  );
}
