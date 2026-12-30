// Which icon stands for what, in one place, so Today, Settings and the lists agree.
import type { SentKind } from "@/lib/alerts";
import { isAppKind, type AppKind } from "@/lib/programme-rules";
import type { IconName } from "./icons";

const KIND_ICONS: Record<AppKind, IconName> = { official: "official", parliament: "office", assembly: "office", wedding: "rings", birthday: "cake", function: "sparkle", private: "lock" };
export const kindIcon = (kind: string): IconName => (isAppKind(kind) ? KIND_ICONS[kind] : "sparkle");

export const ALERT_ICONS: Record<SentKind, IconName> = {
  fileStuck: "reports",
  greeting: "clock",
  fileStill: "hourglass",
  lastDate: "calendar",
  fundUsed: "fund",
  yearEnd: "calendar",
  workDone: "check",
  weekly: "chart",
  onTheWay: "map",
  leftYet: "car",
  arrivedYet: "map",
  overYet: "car",
  followUp: "history",
  promise: "todo",
  taskDone: "check",
  daySheet: "calendar",
  runningLate: "clock",
  journey: "ticket",
  journeyNow: "flight",
  landedYet: "flight",
  paperEnds: "reports",
};
