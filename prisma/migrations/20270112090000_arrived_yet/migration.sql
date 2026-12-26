-- "Arrived?" and "Left?" for every programme, with a time of one's own, and the reminder before a
-- vehicle paper or driving licence ends (owner, 26 Dec 2026): when the last programme of a day was
-- left, arriving without "left" marked, a question that waits for a clock time, and three more alerts
-- the Global Admin chooses the people of. A stage of a work may have more than
-- one officer, chosen while planning it or when the file moves; the one officer of an older move is
-- copied. Parliament is a type of programme (shown for a Member of Parliament only).
-- Nothing that is stored changes. Safe to run twice.
ALTER TABLE "programmes" ADD COLUMN IF NOT EXISTS "overAt" TIMESTAMP(3);
ALTER TABLE "programmes" ADD COLUMN IF NOT EXISTS "overVia" TEXT;
ALTER TABLE "trips" DROP CONSTRAINT IF EXISTS "trips_marks_check";
ALTER TABLE "trips" ADD CONSTRAINT "trips_marks_check" CHECK ("arrivedAt" IS NULL OR "departedAt" IS NULL OR "arrivedAt" >= "departedAt");
ALTER TABLE "alert_questions" DROP CONSTRAINT IF EXISTS "alert_questions_unit_check";
ALTER TABLE "alert_questions" ADD CONSTRAINT "alert_questions_unit_check" CHECK ("unit" IN ('minutes', 'days', 'clock'));
ALTER TABLE "alert_recipients" DROP CONSTRAINT IF EXISTS "alert_recipients_alert_check";
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_alert_check"
  CHECK ("alert" IN ('fileStuck', 'fileStill', 'lastDate', 'fundUsed', 'yearEnd', 'workDone', 'weekly', 'onTheWay', 'leftYet', 'arrivedYet', 'overYet', 'taskDone', 'daySheet', 'paperEnds'));

CREATE TABLE IF NOT EXISTS "work_move_officers" (
  "moveId" UUID NOT NULL REFERENCES "work_moves" ("id") ON DELETE CASCADE,
  "officerId" UUID NOT NULL REFERENCES "officers" ("id") ON DELETE RESTRICT,
  "position" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("moveId", "officerId")
);
CREATE INDEX IF NOT EXISTS "work_move_officers_officerId_idx" ON "work_move_officers" ("officerId");
INSERT INTO "work_move_officers" ("moveId", "officerId")
  SELECT "id", "officerId" FROM "work_moves" WHERE "officerId" IS NOT NULL ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS "work_stage_officers" (
  "workId" UUID NOT NULL REFERENCES "works" ("id") ON DELETE RESTRICT,
  "stageId" UUID NOT NULL REFERENCES "work_stages" ("id") ON DELETE RESTRICT,
  "officerId" UUID NOT NULL REFERENCES "officers" ("id") ON DELETE RESTRICT,
  "position" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("workId", "stageId", "officerId")
);
CREATE INDEX IF NOT EXISTS "work_stage_officers_stageId_idx" ON "work_stage_officers" ("stageId");
CREATE INDEX IF NOT EXISTS "work_stage_officers_officerId_idx" ON "work_stage_officers" ("officerId");

INSERT INTO "programme_kinds" ("code", "position") VALUES ('parliament', 15) ON CONFLICT ("code") DO NOTHING;
