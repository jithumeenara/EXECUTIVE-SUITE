-- Phase 5 of the rebuild, travel (REBUILD.md 11, pictures app-18 and app-19): the people who go
-- along or drive (most have no login; Telegram only, later), the office's vehicles, one trip for
-- each programme with its driver, vehicle and people, and for long trips the flight, train or car
-- legs with ticket and pickup. Departed / Arrived are stored once, with who marked them (a login,
-- or a person without one) and where (app or Telegram), so both places show the same.
-- Phones and ticket numbers are sealed text (src/lib/field-crypto.ts). People and vehicles are
-- switched off, never deleted, so old trips keep their names. Links to "user" are SET NULL.
-- A trip belongs to its programme and goes with it. Safe to run twice.

CREATE TABLE IF NOT EXISTS "people" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'staff',
    "phoneSealed" TEXT,
    "userId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "people_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "people_userId_key" ON "people"("userId");
CREATE INDEX IF NOT EXISTS "people_active_role_idx" ON "people"("active", "role");
CREATE UNIQUE INDEX IF NOT EXISTS "people_name_lower_key" ON "people"(lower("name"));

CREATE TABLE IF NOT EXISTS "vehicles" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "number" TEXT,
    "defaultDriverId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "vehicles_name_lower_key" ON "vehicles"(lower("name"));

CREATE TABLE IF NOT EXISTS "trips" (
    "id" UUID NOT NULL,
    "programmeId" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'road',
    "fromPlaceId" UUID,
    "ownKm" INTEGER,
    "ownMinutes" INTEGER,
    "leaveAt" TIMESTAMP(3),
    "driverId" UUID,
    "vehicleId" UUID,
    "note" TEXT,
    "departedAt" TIMESTAMP(3),
    "departedById" TEXT,
    "departedByPersonId" UUID,
    "departedVia" TEXT,
    "arrivedAt" TIMESTAMP(3),
    "arrivedById" TEXT,
    "arrivedByPersonId" UUID,
    "arrivedVia" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "trips_programmeId_key" ON "trips"("programmeId");
CREATE INDEX IF NOT EXISTS "trips_driverId_idx" ON "trips"("driverId");
CREATE INDEX IF NOT EXISTS "trips_vehicleId_idx" ON "trips"("vehicleId");

CREATE TABLE IF NOT EXISTS "trip_people" (
    "tripId" UUID NOT NULL,
    "personId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trip_people_pkey" PRIMARY KEY ("tripId", "personId")
);
CREATE INDEX IF NOT EXISTS "trip_people_personId_idx" ON "trip_people"("personId");

CREATE TABLE IF NOT EXISTS "trip_legs" (
    "id" UUID NOT NULL,
    "tripId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "mode" TEXT NOT NULL,
    "fromText" TEXT NOT NULL,
    "toText" TEXT NOT NULL,
    "departsAt" TIMESTAMP(3) NOT NULL,
    "arrivesAt" TIMESTAMP(3) NOT NULL,
    "carrier" TEXT,
    "ticketSealed" TEXT,
    "pickupPersonId" UUID,
    "pickupName" TEXT,
    "pickupPhoneSealed" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "trip_legs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "trip_legs_tripId_position_key" ON "trip_legs"("tripId", "position");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_userId_fkey') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_createdById_fkey') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_updatedById_fkey') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_defaultDriverId_fkey') THEN
    ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_defaultDriverId_fkey" FOREIGN KEY ("defaultDriverId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_createdById_fkey') THEN
    ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_updatedById_fkey') THEN
    ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_programmeId_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_fromPlaceId_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_fromPlaceId_fkey" FOREIGN KEY ("fromPlaceId") REFERENCES "places"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_driverId_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_vehicleId_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_departedById_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_departedById_fkey" FOREIGN KEY ("departedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_arrivedById_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_arrivedById_fkey" FOREIGN KEY ("arrivedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_departedByPersonId_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_departedByPersonId_fkey" FOREIGN KEY ("departedByPersonId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_arrivedByPersonId_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_arrivedByPersonId_fkey" FOREIGN KEY ("arrivedByPersonId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_createdById_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_updatedById_fkey') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_people_tripId_fkey') THEN
    ALTER TABLE "trip_people" ADD CONSTRAINT "trip_people_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_people_personId_fkey') THEN
    ALTER TABLE "trip_people" ADD CONSTRAINT "trip_people_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_tripId_fkey') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_pickupPersonId_fkey') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_pickupPersonId_fkey" FOREIGN KEY ("pickupPersonId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_role_check') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_role_check" CHECK ("role" IN ('driver', 'gunman', 'pa', 'photographer', 'staff', 'other'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_name_check') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_name_check" CHECK (length(btrim("name")) BETWEEN 1 AND 120);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_version_check') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_version_check" CHECK ("version" >= 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_name_check') THEN
    ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_name_check" CHECK (length(btrim("name")) BETWEEN 1 AND 120);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_version_check') THEN
    ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_version_check" CHECK ("version" >= 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_kind_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_kind_check" CHECK ("kind" IN ('road', 'long'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_own_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_own_check" CHECK (("ownKm" IS NULL OR "ownKm" BETWEEN 0 AND 5000) AND ("ownMinutes" IS NULL OR "ownMinutes" BETWEEN 1 AND 2880));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_marks_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_marks_check" CHECK (("arrivedAt" IS NULL OR "departedAt" IS NOT NULL) AND ("arrivedAt" IS NULL OR "arrivedAt" >= "departedAt"));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_via_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_via_check" CHECK (("departedVia" IS NULL OR "departedVia" IN ('app', 'telegram')) AND ("arrivedVia" IS NULL OR "arrivedVia" IN ('app', 'telegram')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_version_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_version_check" CHECK ("version" >= 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_mode_check') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_mode_check" CHECK ("mode" IN ('flight', 'train', 'car', 'bus', 'other'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_time_check') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_time_check" CHECK ("arrivesAt" > "departsAt");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trip_legs_position_check') THEN
    ALTER TABLE "trip_legs" ADD CONSTRAINT "trip_legs_position_check" CHECK ("position" BETWEEN 1 AND 20);
  END IF;
END $$;
