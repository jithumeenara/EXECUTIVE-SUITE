"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, IconTile } from "@/components/ui/icons";
import { Popup } from "@/components/ui/popup";
import { useLocale, useT } from "@/i18n/client";
import { googleName, googleWhy, type KeyState } from "@/lib/map-problem";
import { checkGoogleKeys, type KeysAnswer } from "./actions";

/** "Verify Google keys": asks Google now and shows a tick, or what to do, for each use of the keys. */
export function VerifyKeys({ map }: { map: boolean }) {
  const w = useT().system;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-big btn-sec key-verify" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {w.verify}
      </button>
      <Popup open={open} onClose={() => setOpen(false)} label={w.verify}>
        <Result map={map} onClose={() => setOpen(false)} />
      </Popup>
    </>
  );
}

function Result({ map, onClose }: { map: boolean; onClose: () => void }) {
  const t = useT();
  const w = t.system;
  const [server, setServer] = useState<KeysAnswer | null>(null);
  const [drawn, setDrawn] = useState<{ ok: boolean; text: string; name: string } | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    // Once for each opening: every question counts as a call to Google.
    if (asked.current) return;
    asked.current = true;
    checkGoogleKeys().then(setServer, () => setServer({ ok: false, say: "failed" }));
  }, []);
  const heard = useCallback(
    (m: { why: string; detail: string } | null) => {
      if (!m) return setDrawn({ ok: true, text: "", name: "" });
      if (m.why === "google") return setDrawn({ ok: false, text: t.map.googleWhy[googleWhy(m.detail)].replace("{site}", location.origin), name: googleName(m.detail) });
      setDrawn({ ok: false, text: w.keyWhy[m.why === "off" ? "off" : m.why === "noKey" ? "none" : "limit"], name: "" });
    },
    [t, w],
  );
  const line = (s: KeyState | null) => (s === null ? null : { ok: s === "ok", text: s === "ok" ? "" : w.keyWhy[s], name: "" });
  const refused = server && !server.ok ? { ok: false, text: t.refusals[server.say], name: "" } : null;
  return (
    <>
      <IconTile name="key" />
      <h2 className="popup-ask">{w.verify}</h2>
      <ul className="key-checks" aria-live="polite">
        <Line name={w.checkRoads} state={refused ?? line(server?.ok ? server.roads : null)} />
        <Line name={w.checkPlaces} state={refused ?? line(server?.ok ? server.places : null)} />
        <Line name={w.checkMap} state={map ? drawn : { ok: false, text: w.keyWhy.none, name: "" }} />
      </ul>
      {map && drawn?.ok !== false ? <TryMap title={w.checkMap} onAnswer={heard} /> : null}
      <div className="popup-btns">
        <button type="button" className="btn-big btn-pri" data-first onClick={onClose}>
          {t.common.ok}
        </button>
      </div>
    </>
  );
}

function Line({ name, state }: { name: string; state: { ok: boolean; text: string; name: string } | null }) {
  const w = useT().system;
  return (
    <li className={state ? (state.ok ? "key-ok" : "key-bad") : "key-wait"} aria-busy={state ? undefined : true}>
      <Icon name={state ? (state.ok ? "check" : "warn") : "hourglass"} />
      <span>
        <b>{name}</b>
        <small>
          {state ? (state.ok ? w.keyWorks : state.text) : w.checking}
          {state?.name ? <code>{state.name}</code> : null}
        </small>
      </span>
    </li>
  );
}

/** Nobody but a browser can try the map key: the map page's own frame is opened small. */
function TryMap({ title, onAnswer }: { title: string; onAnswer: (failed: { why: string; detail: string } | null) => void }) {
  const locale = useLocale();
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    let said = false;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const say = (m: { why: string; detail: string } | null) => {
      if (said && !m) return;
      said = true;
      onAnswer(m);
    };
    const late = setTimeout(() => !said && say({ why: "google", detail: "slow" }), 20_000);
    const hear = (e: MessageEvent) => {
      if (e.origin !== location.origin || !frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data as { type?: string; why?: unknown; detail?: unknown } | null;
      // Google may draw first and refuse the key a moment later.
      if (m?.type === "drawn") settle = setTimeout(() => say(null), 1500);
      if (m?.type === "failed") {
        clearTimeout(settle);
        say({ why: String(m.why), detail: typeof m.detail === "string" ? m.detail : "" });
      }
    };
    addEventListener("message", hear);
    return () => {
      removeEventListener("message", hear);
      clearTimeout(late);
      clearTimeout(settle);
    };
  }, [onAnswer]);
  return <iframe ref={frame} className="key-map" title={title} src={`/api/map-frame?lang=${locale}&theme=light`} tabIndex={-1} />;
}
