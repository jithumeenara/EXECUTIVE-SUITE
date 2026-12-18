-- Who drives an executive on a day.
-- day_drivers: "everyDay" rows say who drives from that day on (the usual driver: the latest one
--   counts, so what was before stays as it was); the other rows are for that one day only and win
--   over it. No driver in a row means that nobody drives.
-- Only a new table: nothing that exists is altered. Safe to run twice.

CREATE TABLE IF NOT EXISTS "day_drivers" (
    "executiveId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "everyDay" BOOLEAN NOT NULL DEFAULT false,
    "driverId" UUID,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "day_drivers_pkey" PRIMARY KEY ("executiveId", "date", "everyDay")
);

CREATE INDEX IF NOT EXISTS "day_drivers_driverId_idx" ON "day_drivers"("driverId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_drivers_executiveId_fkey') THEN
        ALTER TABLE "day_drivers" ADD CONSTRAINT "day_drivers_executiveId_fkey" FOREIGN KEY ("executiveId") REFERENCES "executives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_drivers_driverId_fkey') THEN
        ALTER TABLE "day_drivers" ADD CONSTRAINT "day_drivers_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_drivers_createdById_fkey') THEN
        ALTER TABLE "day_drivers" ADD CONSTRAINT "day_drivers_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
