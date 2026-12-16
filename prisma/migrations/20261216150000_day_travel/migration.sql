-- Phase C2, the day between two programmes.
-- venue_routes: the road between two places as the PA typed it (km, minutes or both). It wins over
--   every estimate and is remembered for the same two places, in both directions: one row per pair,
--   the smaller id first.
-- programme_breaks: a tea break (or another short stop) after a programme, before the next one. Its
--   minutes are added to the travel time; official times are never changed.
-- Only new tables: nothing that exists is altered. Safe to run twice.

CREATE TABLE IF NOT EXISTS "venue_routes" (
    "id" UUID NOT NULL,
    "venueAId" UUID NOT NULL,
    "venueBId" UUID NOT NULL,
    "distanceKm" DOUBLE PRECISION,
    "minutes" INTEGER,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "venue_routes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "venue_routes_pair_order" CHECK ("venueAId" < "venueBId"),
    CONSTRAINT "venue_routes_values" CHECK (
        ("distanceKm" IS NOT NULL OR "minutes" IS NOT NULL)
        AND ("distanceKm" IS NULL OR ("distanceKm" > 0 AND "distanceKm" <= 5000))
        AND ("minutes" IS NULL OR ("minutes" BETWEEN 1 AND 2880))
    )
);

CREATE TABLE IF NOT EXISTS "programme_breaks" (
    "id" UUID NOT NULL,
    "programmeId" UUID NOT NULL,
    "minutes" INTEGER NOT NULL,
    "place" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "programme_breaks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "programme_breaks_minutes" CHECK ("minutes" BETWEEN 5 AND 180)
);

CREATE UNIQUE INDEX IF NOT EXISTS "venue_routes_venueAId_venueBId_key" ON "venue_routes"("venueAId", "venueBId");
CREATE INDEX IF NOT EXISTS "venue_routes_venueBId_idx" ON "venue_routes"("venueBId");
CREATE UNIQUE INDEX IF NOT EXISTS "programme_breaks_programmeId_key" ON "programme_breaks"("programmeId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'venue_routes_venueAId_fkey') THEN
        ALTER TABLE "venue_routes" ADD CONSTRAINT "venue_routes_venueAId_fkey" FOREIGN KEY ("venueAId") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'venue_routes_venueBId_fkey') THEN
        ALTER TABLE "venue_routes" ADD CONSTRAINT "venue_routes_venueBId_fkey" FOREIGN KEY ("venueBId") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'venue_routes_updatedById_fkey') THEN
        ALTER TABLE "venue_routes" ADD CONSTRAINT "venue_routes_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_breaks_programmeId_fkey') THEN
        ALTER TABLE "programme_breaks" ADD CONSTRAINT "programme_breaks_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_breaks_createdById_fkey') THEN
        ALTER TABLE "programme_breaks" ADD CONSTRAINT "programme_breaks_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
