"use client";

import { kindName as nameOfKind } from "@/lib/kinds";
import Link from "next/link";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ActionForm, AskForm, Field, TextInput } from "@/components/form";
import { HereButton } from "@/components/here-button";
import { Arrow, Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { StatusDot } from "@/components/ui/status";
import { useLocale, useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { googleName, googleWhy } from "@/lib/map-problem";
import { FIRST_FILTER, pinsOf, shownPlaces, visits, yearsOf, type MapFilter, type MapPlace } from "@/lib/map-places";
import { deletePlace, savePlace } from "./actions";

type Problem = "noKey" | "off" | "limit" | "google";
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
/** So many places stand in the list at once; the rest come with one tap. */
const PAGE = 60;

/** The map and the list of the same places. The filters change both and never open the map again. */
export function MapScreen({ places, problem: first, list: asked }: { places: MapPlace[]; problem: Problem | null; list: boolean }) {
  const t = useT();
  const w = t.map;
  const [filter, setFilter] = useState(FIRST_FILTER);
  const [problem, setProblem] = useState(first);
  const [detail, setDetail] = useState("");
  const fail = useCallback((why: Problem, name: string) => {
    setDetail(name);
    setProblem(why);
  }, []);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [editKey, setEditKey] = useState<string | null>(null);
  const list = asked || problem !== null;
  const shown = useMemo(() => shownPlaces(places, filter), [places, filter]);
  const years = useMemo(() => yearsOf(places), [places]);
  const kinds = useMemo(() => [...new Set(places.flatMap((p) => p.programmes.map((x) => x.kind)))].sort(), [places]);
  // On the map the card shows what the filter leaves; the list always tells everything of a place.
  const open = (list ? places : shown).find((p) => p.key === openKey) ?? null;
  const edit = places.find((p) => p.key === editKey) ?? null;
  const toggle = (k: "done" | "next" | "work") => setFilter((f) => ({ ...f, [k]: !f[k] }));
  const set = (v: Partial<MapFilter>) => setFilter((f) => ({ ...f, ...v }));

  return (
    <>
      {list ? null : (
        <div className="page-head map-tools">
          <div className="chips" role="group" aria-label={w.filters}>
          <button type="button" aria-pressed={filter.done} onClick={() => toggle("done")}>
            <StatusDot status="done" /> {w.attended}
          </button>
          <button type="button" aria-pressed={filter.next} onClick={() => toggle("next")}>
            <StatusDot status="next" /> {w.upcoming}
          </button>
          <button type="button" aria-pressed={filter.work} onClick={() => toggle("work")}>
            <i className="map-dot-work" aria-hidden="true" /> {w.works}
          </button>
          <select aria-label={w.year} value={filter.year} onChange={(e) => set({ year: e.target.value, month: "" })}>
            <option value="">{w.allYears}</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          {filter.year ? (
            <select aria-label={w.month} value={filter.month} onChange={(e) => set({ month: e.target.value })}>
              <option value="">{w.allMonths}</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={m}>
                  {t.months[i]}
                </option>
              ))}
            </select>
          ) : null}
          <select aria-label={w.kind} value={filter.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">{w.allKinds}</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {kindName(t, k)}
              </option>
            ))}
          </select>
          </div>
        </div>
      )}
      {list ? (
        <PlaceList places={places} problem={problem} detail={detail} onOpen={setOpenKey} onEdit={setEditKey} />
      ) : (
        <div className="map-area">
          <MapFrame places={shown} selected={openKey} onOpen={setOpenKey} onFail={fail} />
          {pinsOf(shown).length ? null : <p className="map-none">{w.noneShown}</p>}
          {open ? (
            <section className="map-card" aria-label={open.name}>
              <PlaceCard place={open} onClose={() => setOpenKey(null)} />
            </section>
          ) : null}
        </div>
      )}
      <Sheet open={list && !!open && !edit} onClose={() => setOpenKey(null)} label={open?.name ?? w.title}>
        {list && open ? <PlaceCard place={open} onClose={() => setOpenKey(null)} /> : null}
      </Sheet>
      <Sheet open={!!edit} onClose={() => setEditKey(null)} label={w.editPlace}>
        {edit ? (
          // A saved place comes back with another version (or spot): the sheet is over then.
          <EditPlace key={edit.key + edit.rows.map((r) => r.updatedAt).join()} place={edit} />
        ) : null}
      </Sheet>
    </>
  );
}

const kindName = (t: Dictionary, k: string) => nameOfKind(t, k);

/** "3 times attended · 1 upcoming · 2 works", or "Not visited yet". */
function countsText(t: Dictionary, p: MapPlace): string {
  const w = t.map;
  const n = visits(p);
  const next = p.programmes.length - n;
  return [n === 1 ? w.once : n ? fmt(w.times, { n }) : p.rows.length ? w.never : null, next ? fmt(w.coming, { n: next }) : null, p.works.length === 1 ? w.oneWork : p.works.length ? fmt(w.workCount, { n: p.works.length }) : null]
    .filter(Boolean)
    .join(" · ");
}

/** The frame with Google's map: one opening is one map load, so it stays while the filters change. */
function MapFrame({ places, selected, onOpen, onFail }: { places: MapPlace[]; selected: string | null; onOpen: (key: string) => void; onFail: (why: Problem, detail: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const frame = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const pins = useMemo(() => pinsOf(places), [places]);

  useEffect(() => {
    const chosen = document.documentElement.dataset.theme;
    const dark = chosen === "dark" || (chosen !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the theme is known only in the browser; set once
    setSrc((s) => s ?? `/api/map-frame?lang=${locale}&theme=${dark ? "dark" : "light"}`);
  }, [locale]);

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== location.origin || !frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data as { type?: string; key?: string; why?: string; detail?: unknown } | null;
      if (m?.type === "ready") setReady(true);
      if (m?.type === "open" && typeof m.key === "string") onOpen(m.key);
      if (m?.type === "failed") onFail(m.why === "noKey" || m.why === "off" || m.why === "limit" ? m.why : "google", typeof m.detail === "string" ? m.detail : "");
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, [onOpen, onFail]);

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ type: "pins", pins, words: { outside: t.map.outside, inside: t.map.inside } }, location.origin);
  }, [ready, pins, t]);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ type: "select", key: selected }, location.origin);
  }, [ready, selected]);

  return (
    <>
      {src ? <iframe ref={frame} src={src} title={t.map.title} className="map-frame" /> : null}
      {ready ? null : (
        <p className="map-wait" role="status">
          {t.map.loading}
        </p>
      )}
    </>
  );
}

/** What happened and what is coming at one place, with the works there. */
function PlaceCard({ place, onClose }: { place: MapPlace; onClose: () => void }) {
  const t = useT();
  const w = t.map;
  const has = place.latitude !== null && place.longitude !== null;
  return (
    <div className="place-card">
      <h2>
        <span>{place.name}</span>
        <button type="button" className="head-btn press" aria-label={w.close} onClick={onClose}>
          <Icon name="close" />
        </button>
      </h2>
      <p>{countsText(t, place)}</p>
      {place.programmes.length || place.works.length ? (
        <div className="list-box place-items">
          {place.programmes.map((p) => (
            <Link key={p.id} href={`/programmes/${p.id}`} className={`list-row st-${p.status}`}>
              <time dateTime={p.date}>{dmy(p.date).slice(0, 5)}</time>
              <span>
                {p.title}
                <small>{[p.date.slice(0, 4), p.status === "done" ? w.attended : w.upcoming, p.file ? w.invitation : null].filter(Boolean).join(" · ")}</small>
              </span>
              <Arrow />
            </Link>
          ))}
          {place.works.map((x) => (
            <Link key={x.id} href={`/fund/work/${x.id}`} className="list-row is-work">
              <time>{w.work}</time>
              <span>{x.name}</span>
              <Arrow />
            </Link>
          ))}
        </div>
      ) : null}
      {has ? (
        <a className="btn-big btn-sec" href={`https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`} target="_blank" rel="noopener noreferrer">
          <Icon name="map" /> {w.directions}
        </a>
      ) : null}
    </div>
  );
}

function PlaceList({ places, problem, detail, onOpen, onEdit }: { places: MapPlace[]; problem: Problem | null; detail: string; onOpen: (key: string) => void; onEdit: (key: string) => void }) {
  const t = useT();
  const w = t.map;
  const [q, setQ] = useState("");
  const [take, setTake] = useState(PAGE);
  const words = useDeferredValue(q).trim().toLowerCase();
  const found = words ? places.filter((p) => p.name.toLowerCase().includes(words)) : places;
  const without = places.filter((p) => p.latitude === null).length;
  return (
    <div className="page-body">
      {problem ? (
        <p className="map-problem" role="status">
          {w.problems[problem]}
          {problem === "google" ? (
            <small>
              {w.googleWhy[googleWhy(detail)].replace("{site}", location.origin)}
              {googleName(detail) ? <code>{googleName(detail)}</code> : null}
            </small>
          ) : null}
        </p>
      ) : null}
      {places.length ? <input type="search" className="input search" aria-label={w.search} placeholder={w.search} value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} /> : null}
      {without && !words ? <p className="note">{without === 1 ? w.oneWithout : fmt(w.without, { n: without })}</p> : null}
      {found.length ? (
        <div className="list-box place-list">
          {found.slice(0, take).map((p) => (
            <div key={p.key} className="place-row">
              <button type="button" className="list-row row-button" onClick={() => onOpen(p.key)}>
                <span>
                  {p.name}
                  <small>{countsText(t, p)}</small>
                </span>
                <Arrow />
              </button>
              {p.latitude === null && p.rows.length ? (
                <button type="button" className="place-link press" onClick={() => onEdit(p.key)}>
                  {w.addLink}
                </button>
              ) : p.rows.length ? (
                <button type="button" className="icon-btn press" aria-label={`${w.editPlace}: ${p.name}`} title={w.editPlace} onClick={() => onEdit(p.key)}>
                  <Icon name="edit" />
                </button>
              ) : (
                <Link href={`/fund/work/${p.works[0]?.id}/edit`} className="icon-btn press" aria-label={`${w.editPlace}: ${p.name}`} title={w.editPlace}>
                  <Icon name="edit" />
                </Link>
              )}
            </div>
          ))}
          {found.length > take ? (
            <button type="button" className="list-row row-button" onClick={() => setTake((n) => n + PAGE)}>
              <span>{fmt(t.today.moreAsks, { n: found.length - take })}</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="empty">{places.length ? w.notFound : w.nothing}</div>
      )}
    </div>
  );
}

function EditPlace({ place }: { place: MapPlace }) {
  const t = useT();
  const w = t.map;
  return (
    <>
      <h2>{w.editPlace}</h2>
      <ActionForm action={savePlace} submit={w.save} working={w.saving} keep>
        <input type="hidden" name="rows" value={JSON.stringify(place.rows)} />
        <Field label={w.name} htmlFor="name">
          <TextInput name="name" defaultValue={place.name} maxLength={300} autoComplete="off" />
        </Field>
        <Field label={w.link} hint={place.latitude === null ? w.linkHint : w.linkKept} htmlFor="link">
          <HereButton field="link">
            <TextInput name="link" inputMode="url" maxLength={2000} autoComplete="off" hint />
          </HereButton>
        </Field>
      </ActionForm>
      <AskForm action={deletePlace} values={{ rows: JSON.stringify(place.rows) }} ask={t.ask.delete} about={`${place.name}: ${w.placeDelAbout}`} className="prog-delete press">
        <Icon name="remove" /> {w.placeDel}
      </AskForm>
    </>
  );
}
