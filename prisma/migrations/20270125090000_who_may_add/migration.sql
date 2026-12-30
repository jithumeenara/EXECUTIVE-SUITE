-- Who may add people and who may add logins (owner, 30 Dec 2026): two ticks on each login, set by the
-- Global Admin only. A new login may do neither until it is ticked. The office logins there are now go on
-- adding people as before; that is written once, when the column is made, so a later choice is never undone.
-- Safe to run twice.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'user' AND column_name = 'addsPeople') THEN
    ALTER TABLE "user" ADD COLUMN "addsPeople" BOOLEAN NOT NULL DEFAULT false;
    UPDATE "user" SET "addsPeople" = true WHERE "role" = 'office' AND "deletedAt" IS NULL;
  END IF;
END $$;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "addsLogins" BOOLEAN NOT NULL DEFAULT false;
