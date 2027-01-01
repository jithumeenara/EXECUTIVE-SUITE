import type { IconName } from "@/components/ui/icons";

// The five places of the bottom bar, in this order (brief section 3).
export const NAV = [
  { key: "today", href: "/", icon: "today" },
  { key: "calendar", href: "/calendar", icon: "calendar" },
  { key: "programmes", href: "/programmes", icon: "programmes" },
  { key: "fund", href: "/fund", icon: "fund" },
  { key: "more", href: "/more", icon: "more" },
] as const satisfies readonly { key: string; href: string; icon: IconName }[];

// The five pages under കൂടുതൽ (brief section 3). On a wide screen the side bar lists them itself.
export const MORE_ITEMS = [
  { key: "profile", href: "/profile", icon: "profile" },
  { key: "map", href: "/map", icon: "map" },
  { key: "todo", href: "/todo", icon: "todo" },
  { key: "reports", href: "/reports", icon: "reports" },
  { key: "settings", href: "/settings", icon: "settings" },
] as const satisfies readonly { key: string; href: string; icon: IconName }[];

// Pages under കൂടുതൽ: the bar marks കൂടുതൽ while one of them is open.
export const MORE_PAGES = ["/more", ...MORE_ITEMS.map((i) => i.href)];

export const under = (path: string, base: string) => path === base || path.startsWith(base + "/");

/** Where something is being typed, or read over the whole screen: no bar there on the phone, so that no tap by mistake loses it. */
export const noBar = (path: string) => /^\/welcome$|^\/programmes\/(new|link)$|^\/programmes\/[^/]+\/(edit|letter)$|^\/fund\/work\/(new|[^/]+\/edit)$/.test(path);

export type NavKey = (typeof NAV)[number]["key"];

/** Which bar item a path belongs to. */
export function navKeyFor(path: string): NavKey | null {
  if (path === "/") return "today";
  if (under(path, "/calendar")) return "calendar";
  if (under(path, "/programmes")) return "programmes";
  if (under(path, "/fund")) return "fund";
  if (MORE_PAGES.some((b) => under(path, b))) return "more";
  return null;
}
