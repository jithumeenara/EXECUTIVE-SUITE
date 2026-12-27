-- Update 9 (docs/rebuild/UPDATE9.md, B): the minutes of the break they are in, so that taking it back leaves the ones
-- that were really taken before it on the same way.
-- Safe to run twice.
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "breakLast" INTEGER;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_break_last_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_break_last_check" CHECK ("breakLast" IS NULL OR ("breakTaken" IS NOT NULL AND "breakLast" BETWEEN 5 AND "breakTaken"));
  END IF;
END $$;
