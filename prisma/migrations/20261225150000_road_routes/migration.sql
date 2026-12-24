-- Road distance and time between two map points, as Google Routes API answered (owner's yes,
-- 24 Dec 2026). One row per pair of points, the same row for both directions ("a" is the smaller
-- of the two "lat,lng" texts), so the app asks Google once per pair and not on every page: the
-- daily allowance (maps.dailyLimit) stays far below the free amount. A point is the place's
-- coordinates rounded to 5 decimals, so a moved place is a new pair and the old answer is not
-- used for it. "km" and "minutes" are null when Google found no road; "fetchedAt" says when it
-- was asked, so a failure is tried again only after a while. The office's own km/minutes still
-- win over this. No personal data. Safe to run twice.

CREATE TABLE IF NOT EXISTS "road_routes" (
    "id" UUID NOT NULL,
    "a" VARCHAR(40) NOT NULL,
    "b" VARCHAR(40) NOT NULL,
    "km" DOUBLE PRECISION,
    "minutes" INTEGER,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "road_routes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "road_routes_a_b_key" ON "road_routes"("a", "b");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'road_routes_values_check') THEN
    ALTER TABLE "road_routes" ADD CONSTRAINT "road_routes_values_check" CHECK (
      "a" <= "b"
      AND ("km" IS NULL OR ("km" >= 0 AND "km" <= 5000))
      AND ("minutes" IS NULL OR ("minutes" >= 1 AND "minutes" <= 2880))
    );
  END IF;
END $$;
