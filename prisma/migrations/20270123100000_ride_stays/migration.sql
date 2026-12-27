-- Update 9 (docs/rebuild/UPDATE9.md, A): a vehicle at the other end of a ticket stays the whole time there unless "only to
-- the place" is ticked, also when its driver is sent in through the link. Coming tickets with nothing written down yet
-- take the new answer; the ones somebody has filled in were seen to by the migration before this one.
-- Safe to run twice: the tickets are changed only together with the default.
SELECT set_config('es.first', (NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'trip_legs' AND column_name = 'rideWhole' AND column_default = 'true'))::text, false);
ALTER TABLE "trip_legs" ALTER COLUMN "rideWhole" SET DEFAULT true;
UPDATE "trip_legs" SET "rideWhole" = true
WHERE "arrivesAt" > now() AT TIME ZONE 'UTC' AND NOT "rideWhole"
  AND "pickupPersonId" IS NULL AND "pickupName" IS NULL AND "rideVehicle" IS NULL
  AND current_setting('es.first') = 'true';
