-- A flight or train stands on its own (owner, 26 Dec 2026): it stays when its programme is deleted,
-- its ends can be places on the map, it can be late, called off, got on and landed, it carries the
-- ticket's photo or PDF, and says who arranges the vehicle at the other end. "visit_notes" keeps
-- answers about a stay in Delhi, such as "no ticket needed". Safe to run twice.
ALTER TABLE "trip_legs" ALTER COLUMN "tripId" DROP NOT NULL;
ALTER TABLE "trip_legs"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "fromPlaceId" UUID,
  ADD COLUMN IF NOT EXISTS "toPlaceId" UUID,
  ADD COLUMN IF NOT EXISTS "plannedDepartsAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "plannedArrivesAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelledForId" UUID,
  ADD COLUMN IF NOT EXISTS "boardedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "landedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "fileName" VARCHAR(200),
  ADD COLUMN IF NOT EXISTS "fileType" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "fileSize" INTEGER,
  ADD COLUMN IF NOT EXISTS "fileKey" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "rideBy" VARCHAR(12),
  ADD COLUMN IF NOT EXISTS "rideState" VARCHAR(10) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS "rideArranger" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "rideArrangerPhoneSealed" TEXT,
  ADD COLUMN IF NOT EXISTS "rideVehicle" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "rideWait" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "rideWhole" BOOLEAN NOT NULL DEFAULT false;

DO $$ BEGIN
  -- The way it goes with its programme changes from "deleted too" to "stays, on its own".
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_tripId_fkey' AND conrelid = '"trip_legs"'::regclass AND confdeltype = 'c') THEN
    ALTER TABLE "trip_legs" DROP CONSTRAINT "trip_legs_tripId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_tripId_fkey' AND conrelid = '"trip_legs"'::regclass) THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_fromPlaceId_fkey') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_fromPlaceId_fkey" FOREIGN KEY ("fromPlaceId") REFERENCES "places"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_toPlaceId_fkey') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_toPlaceId_fkey" FOREIGN KEY ("toPlaceId") REFERENCES "places"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_cancelledForId_fkey') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_cancelledForId_fkey" FOREIGN KEY ("cancelledForId") REFERENCES "programmes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_ride_check') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_ride_check" CHECK (("rideBy" IS NULL OR "rideBy" IN ('organisers', 'office', 'us')) AND "rideState" IN ('none', 'asked', 'ready', 'no'));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "trip_legs_fileKey_key" ON "trip_legs" ("fileKey");
CREATE INDEX IF NOT EXISTS "trip_legs_departsAt_idx" ON "trip_legs" ("departsAt");
CREATE INDEX IF NOT EXISTS "trip_legs_arrivesAt_idx" ON "trip_legs" ("arrivesAt");
CREATE INDEX IF NOT EXISTS "trip_legs_cancelledForId_idx" ON "trip_legs" ("cancelledForId");

CREATE TABLE IF NOT EXISTS "visit_notes" (
  "key" VARCHAR(60) NOT NULL,
  "answer" VARCHAR(12) NOT NULL,
  "byId" TEXT,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "visit_notes_pkey" PRIMARY KEY ("key")
);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'visit_notes_byId_fkey') THEN
    ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_byId_fkey" FOREIGN KEY ("byId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
