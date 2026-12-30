-- Update 10 (docs/rebuild/UPDATE10.md). What a break on the way is for ("other" with words of its own), one
-- place sent from the way (sealed, the last one only), who in the people list is the member, and "seen" for a
-- message that needs no answer. Only new, empty columns.
-- Safe to run twice.
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakNow" VARCHAR(10);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakWords" VARCHAR(60);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "hereSealed" TEXT;
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "hereAt" TIMESTAMP(3);
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "isMember" BOOLEAN;
ALTER TABLE "alerts" ADD COLUMN IF NOT EXISTS "seenAt" TIMESTAMP(3);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_break_now_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_break_now_check" CHECK (
      ("breakNow" IS NULL OR ("breakTaken" IS NOT NULL AND "breakNow" IN ('meal', 'tea', 'rest', 'other')))
      AND ("breakWords" IS NULL OR "breakNow" = 'other'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_here_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_here_check" CHECK (("hereSealed" IS NULL) = ("hereAt" IS NULL));
  END IF;
END $$;
