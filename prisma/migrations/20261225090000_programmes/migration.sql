-- Phase 5 of the rebuild: places, programmes (an invitation is a programme not decided yet),
-- their files, and promises / things to do. One fact is stored once; the calendar, ഇന്ന്, the
-- list and the invitations read the same rows. Links to "user" are SET NULL (logins are switched
-- off, never deleted). Safe to run twice.

CREATE TABLE IF NOT EXISTS "places" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "googlePlaceId" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,
    CONSTRAINT "places_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "places_name_idx" ON "places"("name");
CREATE INDEX IF NOT EXISTS "places_name_lower_idx" ON "places"(lower("name"));

CREATE TABLE IF NOT EXISTS "programmes" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'official',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "placeId" UUID,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "statusNote" TEXT,
    "statusAt" TIMESTAMP(3),
    "statusById" TEXT,
    "invitation" TEXT,
    "invitedBy" TEXT,
    "declineReply" TEXT,
    "postponedFromId" UUID,
    "contactName" TEXT,
    "contactPhoneSealed" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "programmes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "programmes_startsAt_idx" ON "programmes"("startsAt");
CREATE INDEX IF NOT EXISTS "programmes_status_idx" ON "programmes"("status");
CREATE INDEX IF NOT EXISTS "programmes_invitation_idx" ON "programmes"("invitation");
CREATE UNIQUE INDEX IF NOT EXISTS "programmes_postponedFromId_key" ON "programmes"("postponedFromId");

CREATE TABLE IF NOT EXISTS "programme_files" (
    "id" UUID NOT NULL,
    "programmeId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "programme_files_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "programme_files_storageKey_key" ON "programme_files"("storageKey");
CREATE INDEX IF NOT EXISTS "programme_files_programmeId_idx" ON "programme_files"("programmeId");

CREATE TABLE IF NOT EXISTS "todos" (
    "id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "dueOn" DATE,
    "programmeId" UUID,
    "doneAt" TIMESTAMP(3),
    "doneById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "todos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "todos_doneAt_dueOn_idx" ON "todos"("doneAt", "dueOn");
CREATE INDEX IF NOT EXISTS "todos_programmeId_idx" ON "todos"("programmeId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_placeId_fkey') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "places"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_postponedFromId_fkey') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_postponedFromId_fkey" FOREIGN KEY ("postponedFromId") REFERENCES "programmes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_createdById_fkey') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_updatedById_fkey') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_statusById_fkey') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_statusById_fkey" FOREIGN KEY ("statusById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'places_updatedById_fkey') THEN
    ALTER TABLE "places" ADD CONSTRAINT "places_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_files_programmeId_fkey') THEN
    ALTER TABLE "programme_files" ADD CONSTRAINT "programme_files_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_files_uploadedById_fkey') THEN
    ALTER TABLE "programme_files" ADD CONSTRAINT "programme_files_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'todos_programmeId_fkey') THEN
    ALTER TABLE "todos" ADD CONSTRAINT "todos_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'todos_doneById_fkey') THEN
    ALTER TABLE "todos" ADD CONSTRAINT "todos_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'todos_createdById_fkey') THEN
    ALTER TABLE "todos" ADD CONSTRAINT "todos_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_kind_check') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_kind_check" CHECK ("kind" IN ('official', 'wedding', 'birthday', 'function', 'private'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_status_check') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_status_check" CHECK ("status" IN ('planned', 'attended', 'missed', 'cancelled', 'postponed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_invitation_check') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_invitation_check" CHECK ("invitation" IS NULL OR "invitation" IN ('open', 'accepted', 'declined'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_time_check') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_time_check" CHECK ("endsAt" > "startsAt");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_not_self_check') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_not_self_check" CHECK ("postponedFromId" IS NULL OR "postponedFromId" <> "id");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_version_check') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_version_check" CHECK ("version" >= 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_files_size_check') THEN
    ALTER TABLE "programme_files" ADD CONSTRAINT "programme_files_size_check" CHECK ("sizeBytes" > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'places_position_check') THEN
    ALTER TABLE "places" ADD CONSTRAINT "places_position_check" CHECK (("latitude" IS NULL) = ("longitude" IS NULL) AND ("latitude" IS NULL OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)));
  END IF;
END $$;
