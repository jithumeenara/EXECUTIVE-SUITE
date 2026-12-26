-- A way marked far too short for the map is asked about (owner, 26 Dec 2026). When somebody says it is
-- right, the reason is kept with the two times it was said for: another time is asked about again.
-- New empty columns only. Safe to run twice.
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "timesReason" TEXT;
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "timesReasonFor" TEXT;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trips_times_reason_check') THEN
    ALTER TABLE "trips" ADD CONSTRAINT "trips_times_reason_check" CHECK (("timesReason" IS NULL OR length("timesReason") BETWEEN 1 AND 300) AND ("timesReasonFor" IS NULL OR length("timesReasonFor") <= 60));
  END IF;
END $$;
