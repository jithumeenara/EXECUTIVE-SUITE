// The message the executive receives when the driver is at the pickup point.
// Plain text, English only; shown in the app now, sent on Telegram later.
import { formatTime } from "./time";

export interface PickupCardInput {
  pickupPoint: string | null;
  fromPlace: string;
  toPlace: string;
  departAt: Date;
  driverName: string | null;
  driverPhone: string | null;
  vehicleNumber: string | null;
}

export function pickupCard(s: PickupCardInput): { title: string; body: string } {
  const lines = [
    `Pickup point: ${s.pickupPoint || s.fromPlace}`,
    `Driver: ${s.driverName || "not entered"}${s.driverPhone ? `, ${s.driverPhone}` : ""}`,
    `Vehicle: ${s.vehicleNumber || "not entered"}`,
    `Leaving ${formatTime(s.departAt)} for ${s.toPlace}`,
  ];
  return { title: "Your car is here", body: lines.join("\n") };
}
