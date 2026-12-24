"use client";

import Link from "next/link";
import { useState } from "react";
import { PdfPages } from "@/components/pdf-view";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";

export function LetterView({ back, src, download, pdf, alt }: { back: string; src: string; download: string; pdf: boolean; alt: string }) {
  const w = useT().prog;
  const [big, setBig] = useState(false);
  return (
    <div className="letter-view">
      <div className="letter-top">
        <Link href={back} className="head-btn press" aria-label={w.letterClose}>
          <Icon name="close" />
        </Link>
        <a className="btn-big letter-btn press" href={download} download>
          {w.download}
        </a>
        <button type="button" className="btn-big letter-btn press" aria-pressed={big} onClick={() => setBig((v) => !v)}>
          {big ? w.zoomOut : w.zoomIn}
        </button>
      </div>
      {pdf ? (
        <div className="letter-pic is-pdf">
          <PdfPages src={src} label={alt} big={big} />
        </div>
      ) : (
        <div className={`letter-pic${big ? " is-big" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a private file served after sign-in */}
          <img src={src} alt={alt} />
        </div>
      )}
    </div>
  );
}
