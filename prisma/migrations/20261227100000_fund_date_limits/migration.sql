-- Phase 7: the database keeps the date limits the server already checks (REBUILD.md 6.6): a day
-- between 2000-01-01 and 2100-12-31, and an election period of at most 366 days. Only CHECK
-- constraints are added; no data is changed or removed. The order of an election period's days
-- (election_periods_days_check) and a category's own dates (fund_categories_period_check) are
-- already in the funds migration and are not repeated. Safe to run twice.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'election_periods_range_check') THEN
    ALTER TABLE "election_periods" ADD CONSTRAINT "election_periods_range_check" CHECK (
      "fromDay" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'
      AND "toDay" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'
      AND "toDay" - "fromDay" <= 366);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'works_days_check') THEN
    ALTER TABLE "works" ADD CONSTRAINT "works_days_check" CHECK (
      "since" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'
      AND ("followUpOn" IS NULL OR "followUpOn" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_moves_day_check') THEN
    ALTER TABLE "work_moves" ADD CONSTRAINT "work_moves_day_check" CHECK (
      "onDay" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_categories_dates_range_check') THEN
    ALTER TABLE "fund_categories" ADD CONSTRAINT "fund_categories_dates_range_check" CHECK (
      ("periodFrom" IS NULL OR "periodFrom" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31')
      AND ("periodTo" IS NULL OR "periodTo" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'));
  END IF;
END $$;
