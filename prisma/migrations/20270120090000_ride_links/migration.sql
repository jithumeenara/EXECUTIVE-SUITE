-- Links about the vehicle at the other end of a flight or train (update 7, owner, 26 Dec 2026):
-- "fill": who arranges it writes the driver and vehicle, once; the office confirms.
-- "driver": the driver there sees the arrival and whom to call. Only a hash of the token is kept,
-- and what was sent in is sealed. Safe to run twice.
CREATE TABLE IF NOT EXISTS "ride_links" (
  "id" UUID NOT NULL,
  "legId" UUID NOT NULL,
  "purpose" VARCHAR(10) NOT NULL,
  "tokenHash" CHAR(64) NOT NULL,
  "contactId" UUID,
  "tries" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  "endedAt" TIMESTAMP(3),
  "usedAt" TIMESTAMP(3),
  "answerSealed" TEXT,
  "decidedAt" TIMESTAMP(3),
  CONSTRAINT "ride_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ride_links_purpose_check" CHECK ("purpose" IN ('fill', 'driver'))
);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ride_links_legId_fkey') THEN
    ALTER TABLE "ride_links" ADD CONSTRAINT "ride_links_legId_fkey" FOREIGN KEY ("legId") REFERENCES "trip_legs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ride_links_contactId_fkey') THEN
    ALTER TABLE "ride_links" ADD CONSTRAINT "ride_links_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ride_links_createdById_fkey') THEN
    ALTER TABLE "ride_links" ADD CONSTRAINT "ride_links_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "ride_links_tokenHash_key" ON "ride_links" ("tokenHash");
CREATE INDEX IF NOT EXISTS "ride_links_legId_idx" ON "ride_links" ("legId");
-- One link of each kind works at a time for one flight or train.
CREATE UNIQUE INDEX IF NOT EXISTS "ride_links_open_key" ON "ride_links" ("legId", "purpose") WHERE "endedAt" IS NULL AND "usedAt" IS NULL;
