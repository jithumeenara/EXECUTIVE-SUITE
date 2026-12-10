"use client";

import { useState } from "react";
import { SelectField, TextField } from "@/components/form";
import { PICKUP_STATUSES, PICKUP_STATUS, TRAVEL_MODES, TRAVEL_MODE } from "@/lib/labels";

export interface SegmentValues {
  mode: string;
  reference: string;
  bookingRef: string;
  seat: string;
  driverName: string;
  driverPhone: string;
  vehicleNumber: string;
  pickupPoint: string;
  pickupStatus: string;
  distanceKm: string;
}

export const emptySegment: SegmentValues = {
  mode: "ROAD_OWN_CAR",
  reference: "",
  bookingRef: "",
  seat: "",
  driverName: "",
  driverPhone: "",
  vehicleNumber: "",
  pickupPoint: "",
  pickupStatus: "NOT_NEEDED",
  distanceKm: "",
};

/** Mode-specific fields: car → driver and vehicle; train/flight → number, PNR, seat. */
export function SegmentFields({ values }: { values: SegmentValues }) {
  const [mode, setMode] = useState(values.mode);
  const road = mode === "ROAD_OWN_CAR" || mode === "ROAD_ARRANGED_CAR";
  const scheduled = mode === "TRAIN" || mode === "FLIGHT";
  return (
    <fieldset className="space-y-4 rounded-lg border border-line p-4">
      <legend className="px-1 text-sm font-semibold text-ink-soft">Travel details</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Mode" name="mode" value={mode} onChange={(e) => setMode(e.target.value)} options={TRAVEL_MODES.map((m) => ({ value: m, label: TRAVEL_MODE[m] }))} />
        <TextField label="Distance (km)" name="distanceKm" inputMode="decimal" defaultValue={values.distanceKm} hint="Optional" />
      </div>
      {scheduled && (
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={mode === "TRAIN" ? "Train number" : "Flight number"} name="reference" defaultValue={values.reference} placeholder={mode === "TRAIN" ? "e.g. 12623" : "e.g. AI 682"} />
          <TextField label={mode === "TRAIN" ? "PNR" : "Booking reference"} name="bookingRef" defaultValue={values.bookingRef} />
          <TextField label="Seat / coach" name="seat" defaultValue={values.seat} />
        </div>
      )}
      {(road || mode === "OTHER") && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Driver name" name="driverName" defaultValue={values.driverName} />
            <TextField label="Driver phone" name="driverPhone" type="tel" defaultValue={values.driverPhone} />
            <TextField label="Vehicle number" name="vehicleNumber" defaultValue={values.vehicleNumber} placeholder="e.g. KL 01 AB 1234" />
          </div>
          {!scheduled && <input type="hidden" name="reference" value={values.reference} />}
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Pickup point" name="pickupPoint" defaultValue={values.pickupPoint} placeholder="e.g. Kollam station, gate 1" />
        <SelectField
          label="Pickup"
          name="pickupStatus"
          defaultValue={values.pickupStatus || (mode === "ROAD_ARRANGED_CAR" ? "PENDING" : "NOT_NEEDED")}
          options={PICKUP_STATUSES.map((s) => ({ value: s, label: PICKUP_STATUS[s].label }))}
        />
      </div>
    </fieldset>
  );
}
