// Which icon stands for what, in one place, so Today, Settings and the lists agree.
import type { SentKind } from "@/lib/alerts";
import { isKind, type Kind } from "@/lib/programme-rules";
import type { IconName } from "./icons";

const KIND_ICONS: Record<Kind, IconName> = { official: "official", wedding: "rings", birthday: "cake", function: "sparkle", private: "lock" };
export const kindIcon = (kind: string): IconName => (isKind(kind) ? KIND_ICONS[kind] : "official");

export const ALERT_ICONS: Record<SentKind, IconName> = {
  fileStuck: "reports",
  fileStill: "hourglass",
  lastDate: "calendar",
  fundUsed: "fund",
  yearEnd: "calendar",
  workDone: "check",
  weekly: "chart",
  onTheWay: "map",
  leftYet: "car",
  followUp: "history",
  promise: "todo",
  taskDone: "check",
};
