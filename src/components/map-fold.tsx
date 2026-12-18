"use client";

import { useState } from "react";
import { ChevronDown, Map as MapIcon } from "lucide-react";
import { useT } from "@/i18n/client";

/**
 * A Google map on a page, folded: it is loaded only when somebody opens it. `url` comes from
 * placeMapUrl or roadMapUrl (src/lib/google-maps.ts); without a key there is none and nothing is shown.
 */
export function MapFold({ url, name }: { url: string | null; name: string }) {
  const t = useT().maps;
  const [opened, setOpened] = useState(false); // once open it stays, so folding does not load it again
  if (!url) return null;
  return (
    <details onToggle={(e) => e.currentTarget.open && setOpened(true)} className="group/map mt-2 overflow-hidden rounded-xl border border-line">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold transition-colors duration-150 ease-out hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
        <MapIcon className="size-4 shrink-0 text-ink-soft" aria-hidden="true" />
        <span className="min-w-0 flex-1">{t.show}</span>
        <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-200 ease-out group-open/map:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      {/* The key works only for this site's own address, so Google must see where the map is shown. */}
      {opened && <iframe src={url} title={`${t.show}: ${name}`} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen className="block h-72 w-full border-0 border-t border-line bg-canvas" />}
    </details>
  );
}
