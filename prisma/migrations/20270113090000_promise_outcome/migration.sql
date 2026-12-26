-- How a promise ended (owner, 26 Dec 2026): by the work that was made from it, done without a work
-- (with a line on what was done), or it cannot be done (with the reason). A promise ticked before
-- this has none of the three and stays done. Promises whose work is finished already are fulfilled
-- on the day the file reached that stage. Safe to run twice.
ALTER TABLE "todos" ADD COLUMN IF NOT EXISTS "outcome" TEXT;
ALTER TABLE "todos" ADD COLUMN IF NOT EXISTS "outcomeNote" VARCHAR(500);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'todos_outcome_check') THEN
    ALTER TABLE "todos" ADD CONSTRAINT "todos_outcome_check" CHECK (
      ("outcome" IS NULL AND "outcomeNote" IS NULL)
      OR ("doneAt" IS NOT NULL AND "outcome" = 'work' AND "outcomeNote" IS NULL)
      OR ("doneAt" IS NOT NULL AND "outcome" IN ('done', 'cannot') AND length(btrim("outcomeNote")) > 0)
    );
  END IF;
END $$;
UPDATE "todos" t SET "doneAt" = l."onDay"::timestamp, "outcome" = 'work', "updatedAt" = (now() AT TIME ZONE 'UTC')
  FROM "works" w
  CROSS JOIN LATERAL (SELECT m."onDay", s."mark" FROM "work_moves" m JOIN "work_stages" s ON s."id" = m."stageId" WHERE m."workId" = w."id" ORDER BY m."onDay" DESC, m."createdAt" DESC LIMIT 1) l
  WHERE w."id" = t."workId" AND w."removedAt" IS NULL AND l."mark" IN ('finished', 'billPassed') AND t."doneAt" IS NULL;
