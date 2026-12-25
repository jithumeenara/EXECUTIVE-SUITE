-- One list of people (DECISIONS 34 to 37): a person may be the member's own staff with a
-- designation, may stand in for somebody for some days, and may have a login that ends by itself.
-- "Deleted" keeps the row and the name, for old trips and the history; the phone and everything
-- used to sign in are removed by the app. No data is changed here. Safe to run twice.

ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "ownStaff" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "designation" VARCHAR(80);
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "standIn" BOOLEAN NOT NULL DEFAULT false;
-- The last day (IST) somebody who stands in works here; empty = until switched off.
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "untilDay" DATE;
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);

-- The last day (IST) of a temporary login; empty = not temporary.
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "untilDay" DATE;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);

-- The name of somebody who was deleted may be used again. The new rule comes before the old one goes.
CREATE UNIQUE INDEX IF NOT EXISTS "people_name_live_key" ON "people"(lower("name")) WHERE "deletedAt" IS NULL;
DROP INDEX IF EXISTS "people_name_lower_key";

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_deleted_check') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_deleted_check" CHECK ("deletedAt" IS NULL OR (NOT "active" AND "phoneSealed" IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_deleted_check') THEN
    ALTER TABLE "user" ADD CONSTRAINT "user_deleted_check" CHECK ("deletedAt" IS NULL OR (NOT "active" AND "username" IS NULL AND "role" <> 'superadmin'));
  END IF;
END $$;
