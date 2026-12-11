// The message the executive receives when the driver is at the pickup point.
// Plain text, English only. The card is stored as a notification, so it never holds the driver's
// phone (phones are sealed at rest); the trip page it links to shows the phone after sign-in.
import { formatTime } from "./time";

export interface PickupCardInput {
  pickupPoint: string | null;
  fromPlace: string;
  toPlace: string;
  departAt: Date;
  driverName: string | null;
  vehicleNumber: string | null;
}

export function pickupCard(s: PickupCardInput): { title: string; body: string } {
  const lines = [
    `Pickup point: ${s.pickupPoint || s.fromPlace}`,
    `Driver: ${s.driverName || "not entered"}${s.driverName ? " (phone on the trip page)" : ""}`,
    `Vehicle: ${s.vehicleNumber || "not entered"}`,
    `Leaving ${formatTime(s.departAt)} for ${s.toPlace}`,
  ];
  return { title: "Your car is here", body: lines.join("\n") };
}
