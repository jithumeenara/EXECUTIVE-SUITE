// Line icons from the prototypes (24 × 24, stroke 2). One path each.
export const ICONS = {
  today: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  programmes: "M9 6h11M9 12h11M9 18h11M4.5 6h.1M4.5 12h.1M4.5 18h.1",
  fund: "M7 4h10M7 9h10M8 4c7 0 7 9 0 9H7l8 7",
  more: "M4 7h16M4 12h16M4 17h16",
  profile: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.5-7 8-7s8 3 8 7",
  map: "M12 21s7-6 7-12a7 7 0 10-14 0c0 6 7 12 7 12zM12 11.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5",
  here: "M12 18.5a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M12 13.2a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4",
  todo: "M4 5h16v15H4zM8 12l3 3 5-6",
  reports: "M6 3h9l4 4v14H6zM9 12h7M9 16h7",
  settings: "M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5",
  add: "M12 5v14M5 12h14",
  back: "M20 12H5M11 5l-7 7 7 7",
  close: "M6 6l12 12M18 6L6 18",
  prev: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  edit: "M4 20h4L19 9l-4-4L4 16zM12.5 7.5l4 4",
  remove: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5",
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** The small arrow at the end of a card or row; takes the status ink (--k) when inside one. */
export function Arrow() {
  return (
    <svg className="ar" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3l5 5-5 5" />
    </svg>
  );
}

export function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 12a4.5 4.5 0 100-9 4.5 4.5 0 000 9zm0 2c-4.4 0-8 2.5-8 6v1h16v-1c0-3.5-3.6-6-8-6z" />
    </svg>
  );
}
