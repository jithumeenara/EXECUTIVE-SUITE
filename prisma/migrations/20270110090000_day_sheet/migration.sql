-- The whole day's schedule on Telegram every morning ("daySheet"), also to people without a login
-- who are ticked for it, and a visit to a work as a programme of its own that knows its work (owner,
-- 25 Dec 2026). Nobody is ticked and no programme has a work yet. Safe to run twice.
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "daySheet" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "programmes" ADD COLUMN IF NOT EXISTS "workId" UUID;
CREATE INDEX IF NOT EXISTS "programmes_workId_idx" ON "programmes" ("workId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_workId_fkey') THEN
    ALTER TABLE "programmes" ADD CONSTRAINT "programmes_workId_fkey" FOREIGN KEY ("workId") REFERENCES "works" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
ALTER TABLE "alert_recipients" DROP CONSTRAINT IF EXISTS "alert_recipients_alert_check";
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_alert_check"
  CHECK ("alert" IN ('fileStuck', 'fileStill', 'lastDate', 'fundUsed', 'yearEnd', 'workDone', 'weekly', 'onTheWay', 'leftYet', 'taskDone', 'daySheet'));
