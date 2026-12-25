// What the app opens with (owner, 25 Dec 2026): the dashboard, or Today. Each login chooses under
// Settings; both stand as tabs beside each other. Pure.

export const HOME_VIEWS = ["dashboard", "today"] as const;
export type HomeView = (typeof HOME_VIEWS)[number];
export const readHomeView = (v: unknown): HomeView => (v === "today" ? "today" : "dashboard");

export const HOME_TABS = ["dashboard", "day", "answers"] as const;
export type HomeTab = (typeof HOME_TABS)[number];

/** The tab an address asks for; without one, the login's own choice. */
export function homeTab(asked: unknown, view: HomeView): HomeTab {
  if (typeof asked === "string" && (HOME_TABS as readonly string[]).includes(asked)) return asked as HomeTab;
  return view === "today" ? "day" : "dashboard";
}

/** The address of a tab: the one the app opens with has the plain one. */
export const homeHref = (tab: HomeTab, view: HomeView) => (tab === homeTab(undefined, view) ? "/" : `/?tab=${tab}`);

export type DayPart = "morning" | "noon" | "evening" | "night";
/** For the greeting and the colours of the sky: 5 to 11, 12 to 15, 16 to 18, then night. IST hours. */
export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 16) return "noon";
  if (hour >= 16 && hour < 19) return "evening";
  return "night";
}
