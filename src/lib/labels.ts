// Display labels and colour tones for enum values. English only (decision of 10 Dec 2026).

export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "brand";

export const PROGRAMME_STATUSES = ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE", "ONGOING", "COMPLETED", "CANCELLED", "POSTPONED"] as const;
export type ProgrammeStatusValue = (typeof PROGRAMME_STATUSES)[number];

export const PROGRAMME_STATUS: Record<ProgrammeStatusValue, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  PLANNED: { label: "Planned", tone: "info" },
  CONFIRMED: { label: "Confirmed", tone: "success" },
  EN_ROUTE: { label: "En route", tone: "warning" },
  ONGOING: { label: "Ongoing", tone: "brand" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
  POSTPONED: { label: "Postponed", tone: "neutral" },
};

/** Allowed status changes (master plan §9). The server enforces this table. */
export const PROGRAMME_TRANSITIONS: Record<ProgrammeStatusValue, ProgrammeStatusValue[]> = {
  DRAFT: ["PLANNED", "CONFIRMED", "CANCELLED"],
  PLANNED: ["CONFIRMED", "EN_ROUTE", "ONGOING", "CANCELLED", "POSTPONED"],
  CONFIRMED: ["EN_ROUTE", "ONGOING", "CANCELLED", "POSTPONED", "PLANNED"],
  EN_ROUTE: ["ONGOING", "CONFIRMED", "CANCELLED"],
  ONGOING: ["COMPLETED"],
  COMPLETED: ["ONGOING"],
  CANCELLED: ["PLANNED"],
  POSTPONED: ["PLANNED", "CONFIRMED", "CANCELLED"],
};

/** Steps forward in the order they are offered as a button: the first one possible is the main one. */
const FORWARD: ProgrammeStatusValue[] = ["COMPLETED", "ONGOING", "EN_ROUTE", "CONFIRMED", "PLANNED"];

/**
 * The status buttons of a programme: at most two steps forward beside each other (`main` is the red
 * one), everything else (a step back, one more choice) goes into the popup.
 */
export function statusSteps(from: ProgrammeStatusValue, allowed: ProgrammeStatusValue[]): { main: ProgrammeStatusValue | null; steps: ProgrammeStatusValue[]; more: ProgrammeStatusValue[] } {
  // Back to planning, or reopening what was completed, is never the suggestion.
  const back = (to: ProgrammeStatusValue) => from === "COMPLETED" || (["CONFIRMED", "EN_ROUTE"].includes(from) && (to === "PLANNED" || to === "CONFIRMED"));
  const first = FORWARD.filter((to) => allowed.includes(to) && !back(to)).slice(0, 2);
  return { main: first[0] ?? null, steps: allowed.filter((to) => first.includes(to)), more: allowed.filter((to) => !first.includes(to)) };
}

/** Status changes the executive may report from their phone. */
export const EXECUTIVE_TRANSITIONS: ProgrammeStatusValue[] = ["EN_ROUTE", "ONGOING", "COMPLETED"];

export const JOURNEY_STATUSES = ["PLANNED", "BOOKED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
export const JOURNEY_STATUS: Record<(typeof JOURNEY_STATUSES)[number], { label: string; tone: Tone }> = {
  PLANNED: { label: "Planned", tone: "info" },
  BOOKED: { label: "Booked", tone: "info" },
  CONFIRMED: { label: "Confirmed", tone: "success" },
  IN_PROGRESS: { label: "In progress", tone: "brand" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
};

export const TRAVEL_MODES = ["ROAD_OWN_CAR", "ROAD_ARRANGED_CAR", "TRAIN", "FLIGHT", "OTHER"] as const;
export const TRAVEL_MODE: Record<(typeof TRAVEL_MODES)[number], string> = {
  ROAD_OWN_CAR: "Own car",
  ROAD_ARRANGED_CAR: "Arranged car",
  TRAIN: "Train",
  FLIGHT: "Flight",
  OTHER: "Other",
};

export const PICKUP_STATUSES = ["NOT_NEEDED", "PENDING", "CONFIRMED", "DRIVER_ARRIVED", "PICKED_UP"] as const;
export const PICKUP_STATUS: Record<(typeof PICKUP_STATUSES)[number], { label: string; tone: Tone }> = {
  NOT_NEEDED: { label: "No pickup", tone: "neutral" },
  PENDING: { label: "Pickup pending", tone: "warning" },
  CONFIRMED: { label: "Pickup confirmed", tone: "info" },
  DRIVER_ARRIVED: { label: "Driver arrived", tone: "success" },
  PICKED_UP: { label: "Picked up", tone: "success" },
};

export const TASK_PRIORITIES = ["HIGH", "MEDIUM", "LOW"] as const;
export const TASK_PRIORITY: Record<(typeof TASK_PRIORITIES)[number], { label: string; tone: Tone }> = {
  HIGH: { label: "High", tone: "danger" },
  MEDIUM: { label: "Medium", tone: "warning" },
  LOW: { label: "Low", tone: "neutral" },
};

export const TASK_STATUSES = ["OPEN", "IN_PROGRESS", "DONE"] as const;
export const TASK_STATUS: Record<(typeof TASK_STATUSES)[number], { label: string; tone: Tone }> = {
  OPEN: { label: "Open", tone: "info" },
  IN_PROGRESS: { label: "In progress", tone: "warning" },
  DONE: { label: "Done", tone: "success" },
};

export const EXPENSE_CATEGORIES = ["TRAVEL", "FUEL", "TOLL", "PARKING", "DRIVER_ALLOWANCE", "FOOD", "ACCOMMODATION", "PROGRAMME", "OTHER"] as const;
export type ExpenseCategoryValue = (typeof EXPENSE_CATEGORIES)[number];
/** English names; the money pages show the words of `money.category` in the chosen language. */
export const EXPENSE_CATEGORY: Record<ExpenseCategoryValue, string> = {
  TRAVEL: "Travel",
  FUEL: "Fuel",
  TOLL: "Toll",
  PARKING: "Parking",
  DRIVER_ALLOWANCE: "Driver allowance",
  FOOD: "Food",
  ACCOMMODATION: "Stay",
  PROGRAMME: "Programme",
  OTHER: "Other",
};

export const PAYMENT_MODES = ["CASH", "BANK", "UPI"] as const;
export type PaymentModeValue = (typeof PAYMENT_MODES)[number];
export const PAYMENT_MODE: Record<PaymentModeValue, string> = { CASH: "Cash", BANK: "Bank", UPI: "UPI" };

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** 12345650 paise → "₹1,23,456.50" */
export function formatPaise(paise: number): string {
  return inr.format(paise / 100);
}

/** For <input>: 125050 → "1250.50" */
export function paiseToInput(paise: number | null | undefined): string {
  if (paise == null) return "";
  return (paise / 100).toFixed(2).replace(/\.00$/, "");
}

/** Google Maps link (free, no API key): search by coordinates or by name + address. */
export function mapsUrl(v: { name?: string | null; address?: string | null; latitude?: number | null; longitude?: number | null }): string | null {
  if (v.latitude != null && v.longitude != null) {
    return `https://www.google.com/maps/search/?api=1&query=${v.latitude},${v.longitude}`;
  }
  const q = [v.name, v.address].filter(Boolean).join(", ");
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}

export function directionsUrl(from: string, to: string): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=driving`;
}
