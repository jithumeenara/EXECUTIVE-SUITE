-- Update 9 (owner, 27 Dec 2026): the usual car, the car there, breaks (docs/rebuild/UPDATE9.md).
-- 1. vehicles.usual: the car that is there by itself every day (one at most).
-- 2. car_choices: another car or driver for a day, from a programme on, until a date, or for one programme alone.
-- 3. trips: which choice or which ticket its car comes from, and the break on the way to the programme.
-- 4. What is entered already: a coming trip with another car or driver than the usual one, and every private one, keeps
--    it as "only here". A vehicle written down on a coming ticket stays with them the whole time there.
-- Safe to run twice: step 4 is done only when the columns are made.
SELECT set_config('es.first', (NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'vehicles' AND column_name = 'usual'))::text, false);
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "usual" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS "vehicles_one_usual" ON "vehicles" ("usual") WHERE "usual";

CREATE TABLE IF NOT EXISTS "car_choices" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "programmeId" UUID,
  "fromAt" TIMESTAMP(3) NOT NULL,
  "untilAt" TIMESTAMP(3) NOT NULL,
  "away" BOOLEAN NOT NULL DEFAULT false,
  "onlyHere" BOOLEAN NOT NULL DEFAULT false,
  "kind" VARCHAR(10) NOT NULL,
  "driverId" UUID,
  "vehicleId" UUID,
  "words" VARCHAR(160),
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "car_choices_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "car_choices_untilAt_idx" ON "car_choices" ("untilAt");
CREATE INDEX IF NOT EXISTS "car_choices_programmeId_idx" ON "car_choices" ("programmeId");

ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "carChoiceId" UUID;
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "rideLegId" UUID;
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakMinutes" INTEGER;
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakKind" VARCHAR(10);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakPlace" VARCHAR(120);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakOnWay" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakTaken" INTEGER;
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakUntil" TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'car_choices_kind_check') THEN
    ALTER TABLE "car_choices" ADD CONSTRAINT "car_choices_kind_check" CHECK ("kind" IN ('list', 'other', 'none', 'usual'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'car_choices_time_check') THEN
    ALTER TABLE "car_choices" ADD CONSTRAINT "car_choices_time_check" CHECK ("untilAt" > "fromAt");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'car_choices_what_check') THEN
    ALTER TABLE "car_choices" ADD CONSTRAINT "car_choices_what_check" CHECK (("kind" = 'list') = ("driverId" IS NOT NULL OR "vehicleId" IS NOT NULL) AND ("kind" = 'other') = ("words" IS NOT NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'car_choices_programmeId_fkey') THEN
    ALTER TABLE "car_choices" ADD CONSTRAINT "car_choices_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'car_choices_driverId_fkey') THEN
    ALTER TABLE "car_choices" ADD CONSTRAINT "car_choices_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'car_choices_vehicleId_fkey') THEN
    ALTER TABLE "car_choices" ADD CONSTRAINT "car_choices_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_carChoiceId_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_carChoiceId_fkey" FOREIGN KEY ("carChoiceId") REFERENCES "car_choices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_rideLegId_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_rideLegId_fkey" FOREIGN KEY ("rideLegId") REFERENCES "trip_legs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_break_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_break_check" CHECK (
      ("breakMinutes" IS NULL OR "breakMinutes" BETWEEN 5 AND 180)
      AND ("breakMinutes" IS NULL) = ("breakKind" IS NULL)
      AND ("breakKind" IS NULL OR "breakKind" IN ('meal', 'tea', 'rest'))
      AND ("breakTaken" IS NULL OR "breakTaken" BETWEEN 5 AND 600)
      AND ("breakTaken" IS NULL) = ("breakUntil" IS NULL));
  END IF;
END $$;

INSERT INTO "car_choices" ("programmeId", "fromAt", "untilAt", "onlyHere", "kind", "driverId", "vehicleId")
SELECT p."id", p."startsAt", p."startsAt" + interval '1 day', true, 'list', t."driverId", t."vehicleId"
FROM "trips" t
JOIN "programmes" p ON p."id" = t."programmeId"
LEFT JOIN (SELECT min("id"::text)::uuid AS "id", min("defaultDriverId"::text)::uuid AS "driver" FROM "vehicles" WHERE "active" HAVING count(*) = 1) u ON true
WHERE p."endsAt" > now() AT TIME ZONE 'UTC'
  AND t."departedAt" IS NULL AND t."arrivedAt" IS NULL AND t."carChoiceId" IS NULL
  AND (t."driverId" IS NOT NULL OR t."vehicleId" IS NOT NULL)
  AND (p."kind" = 'private' OR t."driverId" IS DISTINCT FROM u."driver" OR t."vehicleId" IS DISTINCT FROM u."id")
  AND NOT EXISTS (SELECT 1 FROM "car_choices" c WHERE c."programmeId" = p."id")
  AND current_setting('es.first') = 'true';

UPDATE "trip_legs" SET "rideWhole" = true
WHERE "arrivesAt" > now() AT TIME ZONE 'UTC' AND "cancelledAt" IS NULL AND NOT "rideWhole" AND "rideState" <> 'no'
  AND ("pickupPersonId" IS NOT NULL OR "pickupName" IS NOT NULL OR "rideVehicle" IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM "trips" t WHERE t."rideLegId" = "trip_legs"."id")
  AND current_setting('es.first') = 'true';
