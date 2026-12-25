-- Phase 7: a category's own list of stages, and one work's own changes to its list: a stage added
-- or skipped for that work alone, with an expected date and an amount for payment in instalments
-- (REBUILD.md 6.6). Adds one column with a default and two empty tables; nothing existing is
-- changed or removed. A stage in use cannot be removed (RESTRICT). Safe to run twice.

ALTER TABLE "work_stages" ADD COLUMN IF NOT EXISTS "usual" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "fund_category_stages" (
    "categoryId" UUID NOT NULL,
    "stageId" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "fund_category_stages_pkey" PRIMARY KEY ("categoryId", "stageId")
);
CREATE INDEX IF NOT EXISTS "fund_category_stages_stageId_idx" ON "fund_category_stages"("stageId");

CREATE TABLE IF NOT EXISTS "work_stage_plans" (
    "workId" UUID NOT NULL,
    "stageId" UUID NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'usual',
    "expectedOn" DATE,
    "amount" BIGINT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "work_stage_plans_pkey" PRIMARY KEY ("workId", "stageId")
);
CREATE INDEX IF NOT EXISTS "work_stage_plans_stageId_idx" ON "work_stage_plans"("stageId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_category_stages_categoryId_fkey') THEN
    ALTER TABLE "fund_category_stages" ADD CONSTRAINT "fund_category_stages_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "fund_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_category_stages_stageId_fkey') THEN
    ALTER TABLE "fund_category_stages" ADD CONSTRAINT "fund_category_stages_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "work_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_stage_plans_workId_fkey') THEN
    ALTER TABLE "work_stage_plans" ADD CONSTRAINT "work_stage_plans_workId_fkey" FOREIGN KEY ("workId") REFERENCES "works"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_stage_plans_stageId_fkey') THEN
    ALTER TABLE "work_stage_plans" ADD CONSTRAINT "work_stage_plans_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "work_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_stage_plans_check') THEN
    ALTER TABLE "work_stage_plans" ADD CONSTRAINT "work_stage_plans_check" CHECK (
      "mode" IN ('usual', 'added', 'skipped')
      AND ("amount" IS NULL OR ("amount" >= 0 AND "amount" <= 1000000000000))
      AND ("expectedOn" IS NULL OR "expectedOn" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'));
  END IF;
END $$;
