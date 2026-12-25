-- The types of a programme are the office's own list (owner, 25 Dec 2026): added, renamed and taken off
-- by an office login. The five there were stay; an empty name means the app's own word for it.
-- "private" is always there: it hides the programme. A type taken off is only switched off.
-- Safe to run twice.
CREATE TABLE IF NOT EXISTS "programme_kinds" (
  "code" TEXT PRIMARY KEY,
  "name" TEXT,
  "position" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "programme_kinds" ("code", "position") VALUES ('official', 10), ('wedding', 20), ('birthday', 30), ('function', 40), ('private', 100000) ON CONFLICT ("code") DO NOTHING;
CREATE UNIQUE INDEX IF NOT EXISTS "programme_kinds_name_key" ON "programme_kinds" (lower("name")) WHERE "active" AND "name" IS NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_kinds_check') THEN
    ALTER TABLE "programme_kinds" ADD CONSTRAINT "programme_kinds_check" CHECK (length("code") <= 20 AND ("name" IS NULL OR length("name") BETWEEN 1 AND 40) AND ("code" <> 'private' OR ("active" AND "name" IS NULL)));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_kind_fkey') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_kind_fkey" FOREIGN KEY ("kind") REFERENCES "programme_kinds" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organiser_links_kind_fkey') THEN
    ALTER TABLE "organiser_links" ADD CONSTRAINT "organiser_links_kind_fkey" FOREIGN KEY ("kind") REFERENCES "programme_kinds" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organiser_links_not_private_check') THEN
    ALTER TABLE "organiser_links" ADD CONSTRAINT "organiser_links_not_private_check" CHECK ("kind" <> 'private');
  END IF;
END $$;
-- The fixed lists of five give way to the table (only the rules, no data).
ALTER TABLE "programmes" DROP CONSTRAINT IF EXISTS "programmes_kind_check";
ALTER TABLE "organiser_links" DROP CONSTRAINT IF EXISTS "organiser_links_kind_check";
