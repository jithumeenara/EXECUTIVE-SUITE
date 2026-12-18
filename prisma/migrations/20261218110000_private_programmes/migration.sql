-- Private programmes and meetings. An Admin (Lead PA) marks a programme private and chooses who may
-- see and manage it, from that executive's PAs and the staff (accounts or staff rows). Admins and the
-- executive always see it. Everybody else sees it as "Busy" (time only) or not at all, as the Admin
-- chose for that programme (src/lib/programme-privacy.ts).
--   programmes.privacy: OPEN (as before), BUSY, HIDDEN. Every programme that exists stays OPEN.
--   programme_access: one row per chosen person, an account or a staff row, never both.
-- Only a new type, a new column with a default and a new table. Safe to run twice.

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ProgrammePrivacy') THEN
        CREATE TYPE "ProgrammePrivacy" AS ENUM ('OPEN', 'BUSY', 'HIDDEN');
    END IF;
END $$;

ALTER TABLE "programmes" ADD COLUMN IF NOT EXISTS "privacy" "ProgrammePrivacy" NOT NULL DEFAULT 'OPEN';

CREATE TABLE IF NOT EXISTS "programme_access" (
    "id" UUID NOT NULL,
    "programmeId" UUID NOT NULL,
    "userId" TEXT,
    "driverId" UUID,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "programme_access_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "programme_access_one_person" CHECK (("userId" IS NULL) <> ("driverId" IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS "programme_access_programmeId_userId_key" ON "programme_access"("programmeId", "userId");
CREATE UNIQUE INDEX IF NOT EXISTS "programme_access_programmeId_driverId_key" ON "programme_access"("programmeId", "driverId");
CREATE INDEX IF NOT EXISTS "programme_access_userId_idx" ON "programme_access"("userId");
CREATE INDEX IF NOT EXISTS "programme_access_driverId_idx" ON "programme_access"("driverId");
CREATE INDEX IF NOT EXISTS "programmes_privacy_idx" ON "programmes"("privacy") WHERE "privacy" <> 'OPEN';

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_access_programmeId_fkey') THEN
        ALTER TABLE "programme_access" ADD CONSTRAINT "programme_access_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    -- The grant is that person's own: it goes with them.
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_access_userId_fkey') THEN
        ALTER TABLE "programme_access" ADD CONSTRAINT "programme_access_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_access_driverId_fkey') THEN
        ALTER TABLE "programme_access" ADD CONSTRAINT "programme_access_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_access_createdById_fkey') THEN
        ALTER TABLE "programme_access" ADD CONSTRAINT "programme_access_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
