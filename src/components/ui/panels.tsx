"use client";

import { createContext, useContext, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

// Parts of one long page behind tabs, switched in place (no request). Every part stays in the page,
// so what was typed in one is kept while another is looked at.

export interface Panel {
  key: string;
  label: string;
  count?: number;
  content: ReactNode;
}

const Go = createContext<(key: string) => void>(() => undefined);

export function Panels({ label, panels, first }: { label: string; panels: Panel[]; first?: string }) {
  const [chosen, setChosen] = useState(first && panels.some((p) => p.key === first) ? first : panels[0].key);
  // The chosen part may go away (a cancelled programme has no travel).
  const on = panels.some((p) => p.key === chosen) ? chosen : panels[0].key;
  const bar = useRef<HTMLDivElement>(null);
  const go = (key: string) => {
    setChosen(key);
    bar.current?.querySelector<HTMLElement>(`#tab-${key}`)?.focus({ preventScroll: true });
  };
  const keys = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = panels.findIndex((p) => p.key === on);
    go(panels[(i + step + panels.length) % panels.length].key);
  };
  return (
    <Go value={go}>
      <div ref={bar} className="panel-tabs" data-swipe="tabs" role="tablist" aria-label={label} onKeyDown={keys}>
        {panels.map((p) => (
          <button key={p.key} type="button" role="tab" id={`tab-${p.key}`} aria-controls={`panel-${p.key}`} aria-selected={p.key === on} tabIndex={p.key === on ? 0 : -1} onClick={() => setChosen(p.key)}>
            {p.label}
            {p.count ? <span className="panel-count">{p.count}</span> : null}
          </button>
        ))}
      </div>
      {panels.map((p) => (
        <div key={p.key} role="tabpanel" id={`panel-${p.key}`} aria-labelledby={`tab-${p.key}`} hidden={p.key !== on}>
          {p.content}
        </div>
      ))}
    </Go>
  );
}

/** A row inside one part that opens another. */
export function PanelLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const go = useContext(Go);
  return (
    <button type="button" className={className} onClick={() => go(to)}>
      {children}
    </button>
  );
}
