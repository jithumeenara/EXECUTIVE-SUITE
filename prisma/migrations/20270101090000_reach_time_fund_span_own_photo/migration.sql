-- Three wishes of the owner (25 Dec 2026, DECISIONS.md 23-25):
-- 1. A programme has its official start and the time the organisers asked the member to be there
--    ("reachAt", null = the start). "endsAt" stays: the app works it out, nobody types it any more.
-- 2. The office decides for each fund what one amount covers: 1, 2 or 3 financial years, or the
--    whole term (0). "spanFrom" is the first year the 2 or 3 years are counted from. Funds that
--    exist were by year and stay so.
-- 3. A photo on a person's own profile: a random file name under UPLOAD_DIR, like the member's.
-- Only adds columns; nothing is changed or removed. Safe to run twice.

ALTER TABLE "programmes" ADD COLUMN IF NOT EXISTS "reachAt" TIMESTAMP(3);

ALTER TABLE "funds" ADD COLUMN IF NOT EXISTS "span" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "funds" ADD COLUMN IF NOT EXISTS "spanFrom" INTEGER;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'funds_span_check') THEN
    ALTER TABLE "funds" ADD CONSTRAINT "funds_span_check" CHECK ("span" IN (0, 1, 2, 3) AND ("span" < 2 OR "spanFrom" IS NOT NULL));
  END IF;
END $$;

ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "photoKey" TEXT;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "photoType" TEXT;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "photoAt" TIMESTAMP(3);
