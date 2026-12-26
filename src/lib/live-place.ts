import { istDateKey, istDayRange } from "./time";

// The live location somebody going along shares in Telegram. Pure. Telegram sends the first place as
// a message with `live_period`, each later one as a change of it; without `live_period` it has ended.

export interface LivePlace {
  lat: number;
  lng: number;
}

/** Until when a place is kept: the sharing itself, and never past the day it began. */
export function liveEnds(startedAt: Date, periodSeconds: number): Date {
  const dayEnds = istDayRange(istDateKey(startedAt)).end;
  const ends = new Date(startedAt.getTime() + Math.min(periodSeconds, 86_400) * 1000);
  return ends < dayEnds ? ends : dayEnds;
}

export const packPlace = (p: LivePlace) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
export function readPlace(v: string | null): LivePlace | null {
  const m = /^(-?\d{1,2}\.\d{6}),(-?\d{1,3}\.\d{6})$/.exec(v ?? "");
  const p = m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
  return p && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 ? p : null;
}
/** A plain Google Maps address: free, no key. */
export const placeUrl = (p: LivePlace) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
