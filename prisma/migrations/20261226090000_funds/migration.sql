-- Phase 6 and 7 of the rebuild, funds (REBUILD.md 6, DECISIONS.md 1-5): fund -> category -> work,
-- the limits of each financial year, money spent before the app was used (both ways kept), the
-- election period, the stages of a work with their five fixed marks, the officers who hold files,
-- and every file move with the days added to a hold. A promise (todo) may belong to a work.
-- Money is whole paise (bigint), never negative; the sums are worked out by src/lib/fund-sums.ts,
-- never stored. Nothing is deleted by the app: funds, stages and officers are switched off, works
-- are taken off (removedAt), a category or stage in use cannot go (RESTRICT), file moves are kept.
-- The officer's phone is sealed text. Links to "user" are plain ids (names kept). Safe to run twice.

-- AlterTable
ALTER TABLE "todos" ADD COLUMN IF NOT EXISTS "workId" UUID;

-- CreateTable
CREATE TABLE IF NOT EXISTS "funds" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "termLimit" BIGINT,
    "carryForward" BOOLEAN NOT NULL DEFAULT false,
    "overTakesNext" BOOLEAN NOT NULL DEFAULT false,
    "openingFy" INTEGER,
    "openingAmount" BIGINT,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "funds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "fund_years" (
    "fundId" UUID NOT NULL,
    "fy" INTEGER NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "fund_years_pkey" PRIMARY KEY ("fundId","fy")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "fund_categories" (
    "id" UUID NOT NULL,
    "fundId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "amount" BIGINT,
    "period" TEXT NOT NULL DEFAULT 'year',
    "periodFrom" DATE,
    "periodTo" DATE,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fund_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "fund_earlier" (
    "fundId" UUID NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'none',
    "fy" INTEGER,
    "totalAll" BIGINT NOT NULL DEFAULT 0,
    "totalThisYear" BIGINT NOT NULL DEFAULT 0,
    "unknownAll" BIGINT NOT NULL DEFAULT 0,
    "unknownThisYear" BIGINT NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fund_earlier_pkey" PRIMARY KEY ("fundId")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "fund_earlier_categories" (
    "categoryId" UUID NOT NULL,
    "all" BIGINT NOT NULL DEFAULT 0,
    "thisYear" BIGINT NOT NULL DEFAULT 0,
    "withinDates" BIGINT,

    CONSTRAINT "fund_earlier_categories_pkey" PRIMARY KEY ("categoryId")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "election_periods" (
    "id" UUID NOT NULL,
    "fromDay" DATE NOT NULL,
    "toDay" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "election_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "work_stages" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "alertDays" INTEGER NOT NULL DEFAULT 6,
    "mark" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "officers" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "designation" TEXT,
    "office" TEXT,
    "phoneSealed" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "officers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "works" (
    "id" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "place" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "fy" INTEGER NOT NULL,
    "since" DATE NOT NULL,
    "sanctioned" BIGINT NOT NULL,
    "spent" BIGINT NOT NULL DEFAULT 0,
    "area" TEXT,
    "esakshi" VARCHAR(40),
    "followUpOn" DATE,
    "responsibleId" UUID,
    "note" TEXT,
    "removedAt" TIMESTAMP(3),
    "removedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "works_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "work_moves" (
    "id" UUID NOT NULL,
    "workId" UUID NOT NULL,
    "stageId" UUID NOT NULL,
    "officerId" UUID,
    "onDay" DATE NOT NULL,
    "spent" BIGINT,
    "note" TEXT,
    "byId" TEXT,
    "byName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "work_extensions" (
    "id" UUID NOT NULL,
    "moveId" UUID NOT NULL,
    "days" INTEGER NOT NULL,
    "byId" TEXT,
    "byName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_extensions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "fund_categories_fundId_position_idx" ON "fund_categories"("fundId", "position");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "works_categoryId_fy_idx" ON "works"("categoryId", "fy");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "work_moves_workId_onDay_idx" ON "work_moves"("workId", "onDay");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "work_extensions_moveId_idx" ON "work_extensions"("moveId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "todos_workId_idx" ON "todos"("workId");

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'todos_workId_fkey') THEN
    ALTER TABLE "todos" ADD CONSTRAINT "todos_workId_fkey" FOREIGN KEY ("workId") REFERENCES "works"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_years_fundId_fkey') THEN
    ALTER TABLE "fund_years" ADD CONSTRAINT "fund_years_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "funds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_categories_fundId_fkey') THEN
    ALTER TABLE "fund_categories" ADD CONSTRAINT "fund_categories_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "funds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_earlier_fundId_fkey') THEN
    ALTER TABLE "fund_earlier" ADD CONSTRAINT "fund_earlier_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "funds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_earlier_categories_categoryId_fkey') THEN
    ALTER TABLE "fund_earlier_categories" ADD CONSTRAINT "fund_earlier_categories_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "fund_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'works_categoryId_fkey') THEN
    ALTER TABLE "works" ADD CONSTRAINT "works_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "fund_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'works_responsibleId_fkey') THEN
    ALTER TABLE "works" ADD CONSTRAINT "works_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_moves_workId_fkey') THEN
    ALTER TABLE "work_moves" ADD CONSTRAINT "work_moves_workId_fkey" FOREIGN KEY ("workId") REFERENCES "works"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_moves_stageId_fkey') THEN
    ALTER TABLE "work_moves" ADD CONSTRAINT "work_moves_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "work_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_moves_officerId_fkey') THEN
    ALTER TABLE "work_moves" ADD CONSTRAINT "work_moves_officerId_fkey" FOREIGN KEY ("officerId") REFERENCES "officers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_extensions_moveId_fkey') THEN
    ALTER TABLE "work_extensions" ADD CONSTRAINT "work_extensions_moveId_fkey" FOREIGN KEY ("moveId") REFERENCES "work_moves"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Values the rules depend on.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'funds_money_check') THEN
    ALTER TABLE "funds" ADD CONSTRAINT "funds_money_check" CHECK ("termLimit" IS NULL OR "termLimit" >= 0);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'funds_opening_check') THEN
    ALTER TABLE "funds" ADD CONSTRAINT "funds_opening_check" CHECK (("openingFy" IS NULL) = ("openingAmount" IS NULL) AND ("openingFy" IS NULL OR "openingFy" BETWEEN 2000 AND 2100));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_years_check') THEN
    ALTER TABLE "fund_years" ADD CONSTRAINT "fund_years_check" CHECK ("amount" >= 0 AND "fy" BETWEEN 2000 AND 2100);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_categories_period_check') THEN
    ALTER TABLE "fund_categories" ADD CONSTRAINT "fund_categories_period_check" CHECK (("period" IN ('year', 'term') AND "periodFrom" IS NULL AND "periodTo" IS NULL) OR ("period" = 'dates' AND "periodFrom" IS NOT NULL AND "periodTo" IS NOT NULL AND "periodFrom" <= "periodTo"));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_categories_amount_check') THEN
    ALTER TABLE "fund_categories" ADD CONSTRAINT "fund_categories_amount_check" CHECK ("amount" IS NULL OR "amount" >= 0);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_earlier_check') THEN
    ALTER TABLE "fund_earlier" ADD CONSTRAINT "fund_earlier_check" CHECK ("mode" IN ('none', 'total', 'byCategory') AND "totalThisYear" BETWEEN 0 AND "totalAll" AND "unknownThisYear" BETWEEN 0 AND "unknownAll" AND ("fy" IS NULL OR "fy" BETWEEN 2000 AND 2100) AND ("mode" = 'none' OR "fy" IS NOT NULL));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fund_earlier_categories_check') THEN
    ALTER TABLE "fund_earlier_categories" ADD CONSTRAINT "fund_earlier_categories_check" CHECK ("thisYear" BETWEEN 0 AND "all" AND ("withinDates" IS NULL OR "withinDates" BETWEEN 0 AND "all"));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'election_periods_days_check') THEN
    ALTER TABLE "election_periods" ADD CONSTRAINT "election_periods_days_check" CHECK ("fromDay" <= "toDay");
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_stages_check') THEN
    ALTER TABLE "work_stages" ADD CONSTRAINT "work_stages_check" CHECK ("alertDays" BETWEEN 0 AND 365 AND ("mark" IS NULL OR "mark" IN ('recommend', 'sanction', 'started', 'finished', 'billPassed')));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'works_check') THEN
    ALTER TABLE "works" ADD CONSTRAINT "works_check" CHECK ("sanctioned" >= 0 AND "spent" >= 0 AND "fy" BETWEEN 2000 AND 2100 AND ("area" IS NULL OR "area" IN ('sc', 'st')));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_moves_spent_check') THEN
    ALTER TABLE "work_moves" ADD CONSTRAINT "work_moves_spent_check" CHECK ("spent" IS NULL OR "spent" >= 0);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_extensions_days_check') THEN
    ALTER TABLE "work_extensions" ADD CONSTRAINT "work_extensions_days_check" CHECK ("days" BETWEEN 1 AND 365);
  END IF;
END $$;

-- Names are unique without regard to case; each fixed mark sits on one stage only.
CREATE UNIQUE INDEX IF NOT EXISTS "funds_name_lower_key" ON "funds"(lower("name"));
CREATE UNIQUE INDEX IF NOT EXISTS "fund_categories_name_lower_key" ON "fund_categories"("fundId", lower("name"));
CREATE UNIQUE INDEX IF NOT EXISTS "work_stages_name_lower_key" ON "work_stages"(lower("name"));
CREATE UNIQUE INDEX IF NOT EXISTS "work_stages_mark_key" ON "work_stages"("mark") WHERE "mark" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "works_open_idx" ON "works"("removedAt");
