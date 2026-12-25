"use client";

import { useState } from "react";
import { ActionForm } from "@/components/form";
import { useT } from "@/i18n/client";
import { submitCategoryStages } from "../../../../actions";

interface Item {
  id: string;
  name: string;
  marked: boolean;
  on: boolean;
}

/** A category's stages: the usual ones, or its own list with a tick and an order for each stage. */
export function StagesForm({ fundId, categoryId, version, own, items }: { fundId: string; categoryId: string; version: number; own: boolean; items: Item[] }) {
  const t = useT();
  const f = t.fundSet;
  const [mode, setMode] = useState<"usual" | "own">(own ? "own" : "usual");
  const [list, setList] = useState(items);
  const move = (i: number, d: -1 | 1) =>
    setList((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const n = [...l];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const tick = (id: string, on: boolean) => setList((l) => l.map((x) => (x.id === id ? { ...x, on } : x)));
  return (
    <ActionForm action={submitCategoryStages} submit={f.save} working={f.saving} className="form-card" keep>
      <input type="hidden" name="id" value={categoryId} />
      <input type="hidden" name="fundId" value={fundId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="mode" value={mode} />
      <label className="fs-check">
        <input type="radio" name="modeChoice" checked={mode === "usual"} onChange={() => setMode("usual")} />
        <span>{f.catStagesUsual}</span>
      </label>
      <label className="fs-check">
        <input type="radio" name="modeChoice" checked={mode === "own"} onChange={() => setMode("own")} />
        <span>{f.catStagesOwn}</span>
      </label>
      <div className="fs-part" hidden={mode !== "own"}>
        <p className="fs-sub">{f.catStagesHint}</p>
        {list.map((s, i) => (
          <div key={s.id} className="fs-pick">
            <label className="fs-check">
              <input type="checkbox" checked={s.on || s.marked} disabled={s.marked} onChange={(e) => tick(s.id, e.target.checked)} />
              <span>
                {s.name}
                {s.marked ? <small>{f.catStagesMarked}</small> : null}
              </span>
            </label>
            <div className="fs-pick-move">
              <button type="button" className="fs-move" aria-label={`${f.up}: ${s.name}`} disabled={i === 0} onClick={() => move(i, -1)}>
                <span aria-hidden="true">↑</span>
              </button>
              <button type="button" className="fs-move" aria-label={`${f.down}: ${s.name}`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                <span aria-hidden="true">↓</span>
              </button>
            </div>
          </div>
        ))}
        {mode === "own" ? list.filter((s) => s.on || s.marked).map((s) => <input key={s.id} type="hidden" name="stage" value={s.id} />) : null}
      </div>
    </ActionForm>
  );
}
