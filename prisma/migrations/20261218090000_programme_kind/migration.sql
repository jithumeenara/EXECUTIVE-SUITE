-- What kind of programme it is: official, or a wedding, a birthday or another personal function.
-- A personal function the executive did not attend (cancelled, postponed, or its day ended without
-- "en route", "ongoing" or "completed") becomes a task for the Primary PA: send wishes, call or plan a
-- visit (src/server/missed-functions.ts). Every programme that exists stays OFFICIAL.
-- Only a new type and a new column with a default: nothing that exists is changed. Safe to run twice.

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ProgrammeKind') THEN
        CREATE TYPE "ProgrammeKind" AS ENUM ('OFFICIAL', 'WEDDING', 'BIRTHDAY', 'FUNCTION');
    END IF;
END $$;

ALTER TABLE "programmes" ADD COLUMN IF NOT EXISTS "kind" "ProgrammeKind" NOT NULL DEFAULT 'OFFICIAL';
