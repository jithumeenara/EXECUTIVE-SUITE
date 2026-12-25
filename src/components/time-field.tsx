"use client";

import { useEffect, useRef, useState } from "react";
import { useInvalid } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { clock12, clockWords, halfDay, readClock } from "@/i18n/format";

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const two = (n: number) => String(n).padStart(2, "0");
const CHANGED = "es-time";

/**
 * A time, always with AM or PM whatever the phone's own clock says. A tap opens the hours and
 * minutes with the time chosen before already marked; it can be typed too ("6:05 pm", "18:05").
 * The form gets "HH:MM". `sameAs`: another time field; the "=" button takes its time and follows it.
 */
export function TimeField({ name, value = "", required = false, sameAs, describedBy }: { name: string; value?: string; required?: boolean; sameAs?: string; describedBy?: string }) {
  const t = useT();
  const w = t.time;
  const bad = useInvalid(name);
  const [text, setText] = useState(value ? clockWords(value) : "");
  const [same, setSame] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const read = readClock(text);

  const other = () => {
    const el = sameAs ? hidden.current?.form?.querySelector<HTMLInputElement>(`input[type=hidden][name="${sameAs}"]`) : null;
    return el ? readClock(el.value) : null;
  };
  useEffect(() => {
    hidden.current?.form?.dispatchEvent(new CustomEvent(CHANGED, { detail: { name, value: read } }));
  }, [name, read]);
  useEffect(() => {
    const form = hidden.current?.form;
    if (!form || !same) return;
    const follow = (e: Event) => {
      const d = (e as CustomEvent<{ name: string; value: string | null }>).detail;
      if (d.name === sameAs) setText(d.value ? clockWords(d.value) : "");
    };
    form.addEventListener(CHANGED, follow);
    return () => form.removeEventListener(CHANGED, follow);
  }, [same, sameAs]);

  const type = (v: string) => {
    setSame(false);
    setText(v);
  };
  const hour = pick ? Number(pick.slice(0, 2)) : 0;
  const minute = pick ? Number(pick.slice(3)) : 0;
  const set = (h: number, m: number) => setPick(`${two(h)}:${two(m)}`);
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort((a, b) => a - b);
  return (
    <div className={`time-field${sameAs ? " has-same" : ""}`}>
      {/* The time of the same field stays with that field: an empty one means "the same". */}
      <input ref={hidden} type="hidden" name={name} value={same ? "" : (read ?? text.trim())} />
      <input
        id={name}
        type="text"
        className="input"
        // The sheet is used on a phone, not the keyboard.
        inputMode="none"
        autoComplete="off"
        maxLength={12}
        value={text}
        placeholder={sameAs ? w.sameShort : "--:--"}
        required={required}
        aria-haspopup="dialog"
        aria-invalid={bad || undefined}
        aria-describedby={describedBy}
        onChange={(e) => type(e.target.value)}
        onBlur={() => read && setText(clockWords(read))}
        onClick={() => setPick(read ?? other() ?? "10:00")}
      />
      {sameAs ? (
        <button
          type="button"
          className="time-same press"
          aria-label={w.same}
          title={w.same}
          aria-pressed={same}
          onClick={() => {
            const at = other();
            setSame(true);
            setText(at ? clockWords(at) : "");
          }}
        >
          <Icon name="same" />
        </button>
      ) : null}
      <Sheet open={pick !== null} onClose={() => setPick(null)} label={w.choose}>
        {pick ? (
          <div className="time-pick">
            <p className="time-now" aria-live="polite">
              {clock12(pick)} <small>{halfDay(pick)}</small>
            </p>
            <div className="time-half" role="group" aria-label="AM / PM">
              {(["AM", "PM"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={halfDay(pick) === x} onClick={() => set((hour % 12) + (x === "PM" ? 12 : 0), minute)}>
                  {x}
                </button>
              ))}
            </div>
            <div className="time-grid" role="group" aria-label={w.hour}>
              <small aria-hidden="true">{w.hour}</small>
              {HOURS.map((h) => (
                <button key={h} type="button" aria-pressed={hour % 12 === h % 12} onClick={() => set((h % 12) + (hour >= 12 ? 12 : 0), minute)}>
                  {h}
                </button>
              ))}
            </div>
            <div className="time-grid" role="group" aria-label={w.minute}>
              <small aria-hidden="true">{w.minute}</small>
              {minutes.map((m) => (
                <button key={m} type="button" aria-pressed={minute === m} onClick={() => set(hour, m)}>
                  {two(m)}
                </button>
              ))}
            </div>
            <div className="time-btns">
              {required ? null : (
                <button
                  type="button"
                  className="btn-big btn-sec"
                  onClick={() => {
                    type("");
                    setPick(null);
                  }}
                >
                  {w.clear}
                </button>
              )}
              <button
                type="button"
                className="btn-big btn-pri"
                data-first
                onClick={() => {
                  type(clockWords(pick));
                  setPick(null);
                }}
              >
                {t.common.ok}
              </button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
