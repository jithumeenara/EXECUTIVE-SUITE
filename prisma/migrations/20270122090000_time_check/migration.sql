-- Update 8 (owner, 26 Dec 2026).
-- 1. trips.ownRoad: which road the office's own km and minutes were typed for, so that they do not count
--    for another one when a programme is put before it. Empty for older rows: they count as before.
-- 2. programmes.endSaid: the office said until when they stay there ("40 minutes are enough"); without it
--    the end is the hour the app counts.
-- Safe to run twice.
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "ownRoad" TEXT;
ALTER TABLE "programmes" ADD COLUMN IF NOT EXISTS "endSaid" BOOLEAN NOT NULL DEFAULT false;
