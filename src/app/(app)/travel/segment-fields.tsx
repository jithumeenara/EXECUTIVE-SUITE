"use client";

import { useState } from "react";
import { SelectField, TextField } from "@/components/form";
import { PICKUP_STATUSES, TRAVEL_MODES } from "@/lib/labels";
import { useT } from "@/i18n/client";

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
  driverId?: string;
  vehicleId?: string;
}

/** Drivers and vehicles from the office lists (Travel → Drivers & vehicles). */
export interface FleetOptions {
  drivers: { value: string; label: string }[];
  vehicles: { value: string; label: string }[];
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
export function SegmentFields({ values, fleet }: { values: SegmentValues; fleet?: FleetOptions }) {
  const tr = useT().travel;
  const t = tr.fields;
  const [mode, setMode] = useState(values.mode);
  const [driverId, setDriverId] = useState(values.driverId ?? "");
  const [vehicleId, setVehicleId] = useState(values.vehicleId ?? "");
  const road = mode === "ROAD_OWN_CAR" || mode === "ROAD_ARRANGED_CAR";
  const scheduled = mode === "TRAIN" || mode === "FLIGHT";
  return (
    <fieldset className="space-y-4 rounded-lg border border-line p-4">
      <legend className="px-1 text-sm font-semibold text-ink-soft">{t.legend}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t.mode} name="mode" value={mode} onChange={(e) => setMode(e.target.value)} options={TRAVEL_MODES.map((m) => ({ value: m, label: tr.mode[m] }))} />
        <TextField label={t.distance} name="distanceKm" inputMode="decimal" defaultValue={values.distanceKm} hint={t.optional} />
      </div>
      {scheduled && (
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={mode === "TRAIN" ? t.trainNumber : t.flightNumber} name="reference" defaultValue={values.reference} placeholder={mode === "TRAIN" ? t.trainPlaceholder : t.flightPlaceholder} />
          <TextField label={mode === "TRAIN" ? t.pnr : t.bookingRef} name="bookingRef" defaultValue={values.bookingRef} />
          <TextField label={t.seat} name="seat" defaultValue={values.seat} />
        </div>
      )}
      {(road || mode === "OTHER") && (
        <>
          {fleet && (fleet.drivers.length > 0 || fleet.vehicles.length > 0) && (
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label={t.driver}
                name="driverId"
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
                placeholder={t.otherDriver}
                options={fleet.drivers}
                hint={t.driverHint}
              />
              <SelectField
                label={t.vehicle}
                name="vehicleId"
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                placeholder={t.otherVehicle}
                options={fleet.vehicles}
                hint={t.vehicleHint}
              />
            </div>
          )}
          {(!driverId || !vehicleId) && (
            <div className="grid gap-4 sm:grid-cols-3">
              {!driverId && (
                <>
                  <TextField label={t.driverName} name="driverName" defaultValue={values.driverName} />
                  <TextField label={t.driverPhone} name="driverPhone" type="tel" defaultValue={values.driverPhone} hint={t.stored} />
                </>
              )}
              {!vehicleId && <TextField label={t.vehicleNumber} name="vehicleNumber" defaultValue={values.vehicleNumber} placeholder={t.vehiclePlaceholder} />}
            </div>
          )}
          {!scheduled && <input type="hidden" name="reference" value={values.reference} />}
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.pickupPoint} name="pickupPoint" defaultValue={values.pickupPoint} placeholder={t.pickupPlaceholder} />
        <SelectField
          label={t.pickup}
          name="pickupStatus"
          defaultValue={values.pickupStatus || (mode === "ROAD_ARRANGED_CAR" ? "PENDING" : "NOT_NEEDED")}
          options={PICKUP_STATUSES.map((s) => ({ value: s, label: tr.pickupStatus[s] }))}
        />
      </div>
    </fieldset>
  );
}
