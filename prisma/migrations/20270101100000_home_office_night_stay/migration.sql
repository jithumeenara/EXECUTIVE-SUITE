-- Where the member's day starts (owner, 25 Dec 2026, DECISIONS.md 28):
-- 1. The home and the office of the member, and from which of them a day usually starts.
-- 2. "night_stays": where the member sleeps a night when it is not as usual (a booked room, or the
--    other of home and office). The next day's first trip starts there. One row a night.
-- Only adds; nothing is changed or removed. Safe to run twice.

ALTER TABLE "member" ADD COLUMN IF NOT EXISTS "homePlaceId" UUID;
ALTER TABLE "member" ADD COLUMN IF NOT EXISTS "officePlaceId" UUID;
ALTER TABLE "member" ADD COLUMN IF NOT EXISTS "dayStart" TEXT NOT NULL DEFAULT 'home';

CREATE TABLE IF NOT EXISTS "night_stays" (
  "night" DATE NOT NULL,
  "kind" TEXT NOT NULL,
  "placeId" UUID,
  "note" VARCHAR(200),
  "byId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "night_stays_pkey" PRIMARY KEY ("night")
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_day_start_check') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_day_start_check" CHECK ("dayStart" IN ('home', 'office'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'night_stays_kind_check') THEN
    ALTER TABLE "night_stays" ADD CONSTRAINT "night_stays_kind_check" CHECK ("kind" IN ('home', 'office', 'away'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_homePlaceId_fkey') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_homePlaceId_fkey" FOREIGN KEY ("homePlaceId") REFERENCES "places"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_officePlaceId_fkey') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_officePlaceId_fkey" FOREIGN KEY ("officePlaceId") REFERENCES "places"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'night_stays_placeId_fkey') THEN
    ALTER TABLE "night_stays" ADD CONSTRAINT "night_stays_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "places"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'night_stays_byId_fkey') THEN
    ALTER TABLE "night_stays" ADD CONSTRAINT "night_stays_byId_fkey" FOREIGN KEY ("byId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
