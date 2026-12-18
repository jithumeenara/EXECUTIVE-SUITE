// The message the executive receives when the driver is at the pickup point, in their own language
// (words: messages.pickup in the dictionaries; English when none are given). Plain text. The card is
// stored as a notification, so it never holds the driver's phone (phones are sealed at rest); the
// trip page it links to shows the phone after sign-in.
import { fmt } from "@/i18n";
import { messages } from "@/i18n/dictionaries/en/messages";
import { formatTime } from "./time";

export interface PickupCardInput {
  pickupPoint: string | null;
  fromPlace: string;
  toPlace: string;
  departAt: Date;
  driverName: string | null;
  vehicleNumber: string | null;
}

export type PickupWords = Record<keyof typeof messages.pickup, string>;

export function pickupCard(s: PickupCardInput, w: PickupWords = messages.pickup): { title: string; body: string } {
  const lines = [
    fmt(w.point, { place: s.pickupPoint || s.fromPlace }),
    s.driverName ? fmt(w.driver, { name: s.driverName }) : w.noDriver,
    s.vehicleNumber ? fmt(w.vehicle, { number: s.vehicleNumber }) : w.noVehicle,
    fmt(w.leaving, { time: formatTime(s.departAt), place: s.toPlace }),
  ];
  return { title: w.title, body: lines.join("\n") };
}
