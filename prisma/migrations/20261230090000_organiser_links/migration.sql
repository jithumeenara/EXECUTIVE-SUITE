-- A one-time link for the organiser of a programme (owner, 25 Dec 2026): somebody of the office makes
-- it, the organiser fills in the programme without a login, and it arrives as an invitation to decide.
-- Only the SHA-256 of the link's token is kept. A link works once and only until "expiresAt".
-- Whoever made it may be deleted later; the row stays. Nothing existing is changed.
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS "organiser_links" (
  "id" UUID NOT NULL,
  "tokenHash" CHAR(64) NOT NULL,
  "forWhom" VARCHAR(120),
  "tries" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "endedAt" TIMESTAMP(3),
  "usedAt" TIMESTAMP(3),
  "programmeId" UUID,
  CONSTRAINT "organiser_links_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "organiser_links_tokenHash_key" ON "organiser_links"("tokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "organiser_links_programmeId_key" ON "organiser_links"("programmeId");
CREATE INDEX IF NOT EXISTS "organiser_links_createdAt_idx" ON "organiser_links"("createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organiser_links_valid_check') THEN
    ALTER TABLE "organiser_links" ADD CONSTRAINT "organiser_links_valid_check" CHECK ("expiresAt" > "createdAt" AND "expiresAt" <= "createdAt" + INTERVAL '2 days' AND "tries" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organiser_links_createdById_fkey') THEN
    ALTER TABLE "organiser_links" ADD CONSTRAINT "organiser_links_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organiser_links_programmeId_fkey') THEN
    ALTER TABLE "organiser_links" ADD CONSTRAINT "organiser_links_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
