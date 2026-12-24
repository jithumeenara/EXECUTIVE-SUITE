"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";

// A programme's PDF letter drawn as pictures in the page with pdf.js (Mozilla, runs in the browser,
// sends nothing anywhere). The file comes from our own /api/files route after sign-in. pdf.js 6
// has no eval at all and runs no PDF scripts; the upload already refused PDFs with scripts inside.

const MAX_PAGES = 30;
const docs = new Map<string, Promise<PDFDocumentProxy>>();

async function openPdf(src: string): Promise<PDFDocumentProxy> {
  let p = docs.get(src);
  if (!p) {
    p = (async () => {
      const pdfjs = await import("pdfjs-dist");
      if (!pdfjs.GlobalWorkerOptions.workerPort) {
        pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
      }
      const res = await fetch(src, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw new Error(`PDF ${res.status}`);
      const data = new Uint8Array(await res.arrayBuffer());
      return pdfjs.getDocument({ data, enableXfa: false }).promise;
    })();
    docs.set(src, p);
    p.catch(() => docs.delete(src));
  }
  return p;
}

type RenderTask = { cancel: () => void; promise: Promise<void> };

/**
 * One drawing at a time per canvas: a new effect (React runs them twice while developing, and again
 * when the page changes) stops the drawing before it, and a stopped one is not called a failure.
 */
class Drawing {
  live = true;
  private task: RenderTask | null = null;
  stop() {
    this.live = false;
    this.task?.cancel();
  }
  async page(doc: PDFDocumentProxy, n: number, canvas: HTMLCanvasElement, cssWidth: number) {
    const page = await doc.getPage(n);
    if (!this.live) return;
    const base = page.getViewport({ scale: 1 });
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.min((cssWidth * ratio) / base.width, 4);
    const vp = page.getViewport({ scale });
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    this.task = page.render({ canvas, viewport: vp });
    await this.task.promise;
    this.task = null;
  }
}

const stopped = (e: unknown) => e instanceof Error && e.name === "RenderingCancelledException";

/** The first page, small: the thumbnail on the programme page. */
export function PdfThumb({ src, label }: { src: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"wait" | "ok" | "bad">("wait");
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const d = new Drawing();
    openPdf(src)
      .then((doc) => d.page(doc, 1, c, c.clientWidth || 160))
      .then(() => d.live && setState("ok"))
      .catch((e) => d.live && !stopped(e) && setState("bad"));
    return () => d.stop();
  }, [src]);
  return (
    <span className={`pdf-thumb is-${state}`}>
      <canvas ref={ref} role="img" aria-label={label} />
      {state !== "ok" ? <span className="pdf-mark">PDF</span> : null}
    </span>
  );
}

/** Every page, one under the other, full width: the full view. Drawn sharp enough for 200 %. */
export function PdfPages({ src, label, big }: { src: string; label: string; big: boolean }) {
  const w = useT().prog;
  const box = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [state, setState] = useState<"wait" | "ok" | "bad">("wait");
  useEffect(() => {
    let live = true;
    openPdf(src)
      .then((doc) => live && setPages(Math.min(doc.numPages, MAX_PAGES)))
      .catch(() => live && setState("bad"));
    return () => {
      live = false;
    };
  }, [src]);
  useEffect(() => {
    const el = box.current;
    if (!pages || !el) return;
    const d = new Drawing();
    const width = Math.min(el.clientWidth * 2, 2400);
    openPdf(src)
      .then(async (doc) => {
        const canvases = Array.from(el.querySelectorAll("canvas"));
        for (let i = 0; i < canvases.length && d.live; i++) await d.page(doc, i + 1, canvases[i], width);
        if (d.live) setState("ok");
      })
      .catch((e) => d.live && !stopped(e) && setState("bad"));
    return () => d.stop();
  }, [src, pages]);
  return (
    <div ref={box} className={`pdf-pages${big ? " is-big" : ""}`} aria-busy={state === "wait" || undefined}>
      {state === "wait" ? <p className="pdf-note">{w.pdfLoading}</p> : null}
      {state === "bad" ? <p className="pdf-note">{w.pdfFailed}</p> : null}
      {Array.from({ length: pages }, (_, i) => (
        <canvas key={i} role="img" aria-label={`${label} · ${fmt(w.pageOf, { n: String(i + 1), all: String(pages) })}`} />
      ))}
    </div>
  );
}
