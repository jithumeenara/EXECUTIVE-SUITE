-- Papers of a vehicle (insurance, pollution, fitness, tax, others) with the day they are valid until and
-- a photo or PDF, and a driver's licence: number (sealed) and last day (owner, 25 Dec 2026).
-- Nothing there is now changes. Safe to run twice.
CREATE TABLE IF NOT EXISTS "vehicle_papers" (
  "id" UUID PRIMARY KEY,
  "vehicleId" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "label" VARCHAR(40) NOT NULL DEFAULT '',
  "validUntil" DATE,
  "fileName" TEXT,
  "contentType" TEXT,
  "sizeBytes" INTEGER,
  "storageKey" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "vehicle_papers_storageKey_key" ON "vehicle_papers" ("storageKey");
CREATE UNIQUE INDEX IF NOT EXISTS "vehicle_papers_one_key" ON "vehicle_papers" ("vehicleId", "kind", lower("label"));
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "licenceSealed" TEXT;
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "licenceUntil" DATE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_papers_vehicleId_fkey') THEN
    ALTER TABLE "vehicle_papers" ADD CONSTRAINT "vehicle_papers_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_papers_check') THEN
    ALTER TABLE "vehicle_papers" ADD CONSTRAINT "vehicle_papers_check" CHECK (
      "kind" IN ('insurance', 'pollution', 'fitness', 'tax', 'other')
      AND ("kind" = 'other') = ("label" <> '')
      AND ("validUntil" IS NOT NULL OR "storageKey" IS NOT NULL));
  END IF;
END $$;
