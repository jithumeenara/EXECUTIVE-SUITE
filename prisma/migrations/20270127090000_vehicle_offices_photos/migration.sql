-- Which offices a vehicle belongs to, a photo of it, and a photo of the vehicle somebody arranges at the other end
-- of a flight or train, sent in through the link (owner, 30 Dec 2026). A photo sent in waits on the link until the
-- office says yes; then it stands on the flight or train. Safe to run twice.
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "photoKey" TEXT;
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "photoType" TEXT;
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "photoAt" TIMESTAMP(3);
ALTER TABLE "ride_links" ADD COLUMN IF NOT EXISTS "photoKey" TEXT;
ALTER TABLE "ride_links" ADD COLUMN IF NOT EXISTS "photoType" TEXT;
ALTER TABLE "trip_legs" ADD COLUMN IF NOT EXISTS "ridePhotoKey" TEXT;
ALTER TABLE "trip_legs" ADD COLUMN IF NOT EXISTS "ridePhotoType" TEXT;

-- One vehicle may belong to several offices. An office taken off the list for good takes only this row along.
CREATE TABLE IF NOT EXISTS "vehicle_offices" (
  "vehicleId" UUID NOT NULL,
  "baseId" UUID NOT NULL,
  CONSTRAINT "vehicle_offices_pkey" PRIMARY KEY ("vehicleId", "baseId")
);
CREATE INDEX IF NOT EXISTS "vehicle_offices_baseId_idx" ON "vehicle_offices" ("baseId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_offices_vehicleId_fkey') THEN
    ALTER TABLE "vehicle_offices" ADD CONSTRAINT "vehicle_offices_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_offices_baseId_fkey') THEN
    ALTER TABLE "vehicle_offices" ADD CONSTRAINT "vehicle_offices_baseId_fkey" FOREIGN KEY ("baseId") REFERENCES "member_bases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
