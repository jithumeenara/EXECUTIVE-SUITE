-- Phase D, the people of the day.
-- day_people: who goes with an executive on one day (IST date): the whole day, or only from or until
--   a time (somebody who joins halfway). A person is an account ("userId") or a staff row
--   ("driverId"), never both; somebody with a staff row and a login is kept by the staff row.
-- day_confirmations: the office has checked an executive's day, usually the evening before. The
--   fingerprint is made from what was confirmed, so a later change shows as "changed since".
-- Neither changes a programme. Only new tables: nothing that exists is altered. Safe to run twice.

CREATE TABLE IF NOT EXISTS "day_people" (
    "id" UUID NOT NULL,
    "executiveId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "userId" TEXT,
    "driverId" UUID,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "day_people_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "day_people_one_person" CHECK (("userId" IS NULL) <> ("driverId" IS NULL)),
    CONSTRAINT "day_people_times" CHECK ("startsAt" IS NULL OR "endsAt" IS NULL OR "endsAt" > "startsAt")
);

CREATE TABLE IF NOT EXISTS "day_confirmations" (
    "id" UUID NOT NULL,
    "executiveId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "day_confirmations_pkey" PRIMARY KEY ("id")
);

-- One row per person and day, and one confirmation per day (empty values never count as equal).
CREATE UNIQUE INDEX IF NOT EXISTS "day_people_executiveId_date_userId_key" ON "day_people"("executiveId", "date", "userId");
CREATE UNIQUE INDEX IF NOT EXISTS "day_people_executiveId_date_driverId_key" ON "day_people"("executiveId", "date", "driverId");
CREATE INDEX IF NOT EXISTS "day_people_date_idx" ON "day_people"("date");
CREATE INDEX IF NOT EXISTS "day_people_userId_idx" ON "day_people"("userId");
CREATE INDEX IF NOT EXISTS "day_people_driverId_idx" ON "day_people"("driverId");
CREATE UNIQUE INDEX IF NOT EXISTS "day_confirmations_executiveId_date_key" ON "day_confirmations"("executiveId", "date");

-- Business records: an executive, an account or a staff row that has them cannot be removed underneath
-- (accounts are kept as a nameless row when deleted). Who wrote it may become empty.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_people_executiveId_fkey') THEN
        ALTER TABLE "day_people" ADD CONSTRAINT "day_people_executiveId_fkey" FOREIGN KEY ("executiveId") REFERENCES "executives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_people_userId_fkey') THEN
        ALTER TABLE "day_people" ADD CONSTRAINT "day_people_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_people_driverId_fkey') THEN
        ALTER TABLE "day_people" ADD CONSTRAINT "day_people_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_people_createdById_fkey') THEN
        ALTER TABLE "day_people" ADD CONSTRAINT "day_people_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_confirmations_executiveId_fkey') THEN
        ALTER TABLE "day_confirmations" ADD CONSTRAINT "day_confirmations_executiveId_fkey" FOREIGN KEY ("executiveId") REFERENCES "executives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_confirmations_confirmedById_fkey') THEN
        ALTER TABLE "day_confirmations" ADD CONSTRAINT "day_confirmations_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
