-- The Google Maps link of a place, as it was pasted (owner, 25 Dec 2026): the name is typed, a tap
-- opens the link. Empty for every place there is now. Safe to run twice.
ALTER TABLE "places" ADD COLUMN IF NOT EXISTS "link" TEXT;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'places_link_check') THEN
    ALTER TABLE "places" ADD CONSTRAINT "places_link_check" CHECK ("link" IS NULL OR ("link" LIKE 'https://%' AND length("link") <= 2000));
  END IF;
END $$;
