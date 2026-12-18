-- What phases 1 and 2 still need to store.
-- Money: how it was paid, finer kinds of expenses, the bill, approval, money in a staff member's
--   hands, and closed months.
-- Trips: tickets on a leg, how late a leg runs, when it arrived.
-- Alerts: a person's quiet hours and channels, browser push, how fast questions are answered.
-- Approvals handed to another PA for some days. The Google place of a venue.
-- Only new tables, new enum values and new columns that are empty or have a fixed default: nothing
-- that exists is altered or removed. Safe to run twice.

ALTER TYPE "ExpenseCategory" ADD VALUE IF NOT EXISTS 'FUEL';
ALTER TYPE "ExpenseCategory" ADD VALUE IF NOT EXISTS 'TOLL';
ALTER TYPE "ExpenseCategory" ADD VALUE IF NOT EXISTS 'PARKING';
ALTER TYPE "ExpenseCategory" ADD VALUE IF NOT EXISTS 'DRIVER_ALLOWANCE';

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PaymentMode') THEN
        CREATE TYPE "PaymentMode" AS ENUM ('CASH', 'BANK', 'UPI');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExpenseStatus') THEN
        CREATE TYPE "ExpenseStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StaffMoneyKind') THEN
        CREATE TYPE "StaffMoneyKind" AS ENUM ('GIVEN', 'RETURNED', 'PAID_BACK');
    END IF;
END $$;

-- Null mode: entered before this was asked.
ALTER TABLE "advances" ADD COLUMN IF NOT EXISTS "mode" "PaymentMode";
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "mode" "PaymentMode";
-- What is there already counted as spent, so it stays approved.
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "status" "ExpenseStatus" NOT NULL DEFAULT 'APPROVED';
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "decidedById" TEXT;
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "decidedAt" TIMESTAMP(3);
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "decisionNote" TEXT;
-- Who paid it from their own hands (an account or a staff row, never both). Neither: the office.
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "spentByUserId" TEXT;
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "spentByDriverId" UUID;
-- The bill: one photo or PDF, kept like the notices (random name outside the web root).
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "receiptKey" TEXT;
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "receiptName" TEXT;
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "receiptType" TEXT;
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "receiptBytes" INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS "expenses_receiptKey_key" ON "expenses"("receiptKey");
CREATE INDEX IF NOT EXISTS "expenses_status_idx" ON "expenses"("status");
CREATE INDEX IF NOT EXISTS "expenses_spentByUserId_idx" ON "expenses"("spentByUserId");
CREATE INDEX IF NOT EXISTS "expenses_spentByDriverId_idx" ON "expenses"("spentByDriverId");

-- Money between the office and one person: given to them, handed back by them, or paid back to them.
CREATE TABLE IF NOT EXISTS "staff_money" (
    "id" UUID NOT NULL,
    "executiveId" UUID NOT NULL,
    "kind" "StaffMoneyKind" NOT NULL,
    "userId" TEXT,
    "driverId" UUID,
    "amountPaise" INTEGER NOT NULL,
    "onDate" DATE NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "staff_money_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_money_one_person" CHECK (("userId" IS NULL) <> ("driverId" IS NULL)),
    CONSTRAINT "staff_money_amount" CHECK ("amountPaise" > 0)
);
CREATE INDEX IF NOT EXISTS "staff_money_executiveId_onDate_idx" ON "staff_money"("executiveId", "onDate");
CREATE INDEX IF NOT EXISTS "staff_money_userId_idx" ON "staff_money"("userId");
CREATE INDEX IF NOT EXISTS "staff_money_driverId_idx" ON "staff_money"("driverId");

-- A closed month of one executive with the figures it was closed with. Opening it again sets
-- reopenedAt, so the history stays.
CREATE TABLE IF NOT EXISTS "month_closings" (
    "id" UUID NOT NULL,
    "executiveId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "openingPaise" BIGINT NOT NULL,
    "advancePaise" BIGINT NOT NULL,
    "expensePaise" BIGINT NOT NULL,
    "closingPaise" BIGINT NOT NULL,
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reopenedById" TEXT,
    "reopenedAt" TIMESTAMP(3),
    CONSTRAINT "month_closings_pkey" PRIMARY KEY ("id")
);
-- One closing in force for a month.
CREATE UNIQUE INDEX IF NOT EXISTS "month_closings_in_force" ON "month_closings"("executiveId", "month") WHERE "reopenedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "month_closings_executiveId_month_idx" ON "month_closings"("executiveId", "month");

-- Tickets (photo or PDF) of a train, flight or bus leg.
CREATE TABLE IF NOT EXISTS "segment_tickets" (
    "id" UUID NOT NULL,
    "segmentId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "segment_tickets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "segment_tickets_storageKey_key" ON "segment_tickets"("storageKey");
CREATE INDEX IF NOT EXISTS "segment_tickets_segmentId_idx" ON "segment_tickets"("segmentId");

-- How late a leg runs, as somebody said it, and when it was said to have arrived. Planned times stay.
ALTER TABLE "journey_segments" ADD COLUMN IF NOT EXISTS "delayMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "journey_segments" ADD COLUMN IF NOT EXISTS "delayNote" TEXT;
ALTER TABLE "journey_segments" ADD COLUMN IF NOT EXISTS "arrivedAt" TIMESTAMP(3);

-- "Add minutes" on a programme: how many, and the end it led to.
ALTER TABLE "programme_status_events" ADD COLUMN IF NOT EXISTS "minutes" INTEGER;
ALTER TABLE "programme_status_events" ADD COLUMN IF NOT EXISTS "newEnd" TIMESTAMP(3);

-- The Google place of a venue (Place IDs may be stored without a time limit).
ALTER TABLE "venues" ADD COLUMN IF NOT EXISTS "placeId" VARCHAR(255);

-- A person's own choices for alerts. No row: every channel, no quiet hours. Minutes after midnight IST.
CREATE TABLE IF NOT EXISTS "alert_preferences" (
    "userId" TEXT NOT NULL,
    "quietFrom" INTEGER,
    "quietUntil" INTEGER,
    "telegram" BOOLEAN NOT NULL DEFAULT true,
    "push" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "alert_preferences_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "alert_preferences_quiet" CHECK (
        ("quietFrom" IS NULL AND "quietUntil" IS NULL)
        OR ("quietFrom" BETWEEN 0 AND 1439 AND "quietUntil" BETWEEN 0 AND 1439 AND "quietFrom" <> "quietUntil")
    )
);

-- Browsers that asked for push messages. Endpoint and keys are sealed; the hash finds the row again.
CREATE TABLE IF NOT EXISTS "push_subscriptions" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "endpointHash" VARCHAR(64) NOT NULL,
    "sealed" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMP(3),
    "failures" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "push_subscriptions_endpointHash_key" ON "push_subscriptions"("endpointHash");
CREATE INDEX IF NOT EXISTS "push_subscriptions_userId_idx" ON "push_subscriptions"("userId");
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "pushSentAt" TIMESTAMP(3);
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "pushAttempts" INTEGER NOT NULL DEFAULT 0;

-- An answered question ("Is it over?", "Departed?", "Arrived?"): when it was sent, when it was answered.
CREATE TABLE IF NOT EXISTS "prompt_answers" (
    "id" UUID NOT NULL,
    "executiveId" UUID NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "userId" TEXT,
    "driverId" UUID,
    "askedAt" TIMESTAMP(3) NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "prompt_answers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "prompt_answers_executiveId_askedAt_idx" ON "prompt_answers"("executiveId", "askedAt");

-- The right to approve changes for an executive, lent to another account for some days.
CREATE TABLE IF NOT EXISTS "approval_delegations" (
    "id" UUID NOT NULL,
    "executiveId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    CONSTRAINT "approval_delegations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "approval_delegations_days" CHECK ("endsOn" >= "startsOn")
);
CREATE INDEX IF NOT EXISTS "approval_delegations_executiveId_endsOn_idx" ON "approval_delegations"("executiveId", "endsOn");
CREATE INDEX IF NOT EXISTS "approval_delegations_userId_idx" ON "approval_delegations"("userId");

DO $$
DECLARE
    fk TEXT[];
BEGIN
    -- table, column, other table, what happens to this row when the other one goes
    FOREACH fk SLICE 1 IN ARRAY ARRAY[
        ['expenses', 'decidedById', 'user', 'SET NULL'],
        ['expenses', 'spentByUserId', 'user', 'RESTRICT'],
        ['expenses', 'spentByDriverId', 'drivers', 'RESTRICT'],
        ['staff_money', 'executiveId', 'executives', 'RESTRICT'],
        ['staff_money', 'userId', 'user', 'RESTRICT'],
        ['staff_money', 'driverId', 'drivers', 'RESTRICT'],
        ['staff_money', 'createdById', 'user', 'SET NULL'],
        ['month_closings', 'executiveId', 'executives', 'RESTRICT'],
        ['month_closings', 'closedById', 'user', 'SET NULL'],
        ['month_closings', 'reopenedById', 'user', 'SET NULL'],
        ['segment_tickets', 'segmentId', 'journey_segments', 'CASCADE'],
        ['segment_tickets', 'uploadedById', 'user', 'SET NULL'],
        ['alert_preferences', 'userId', 'user', 'CASCADE'],
        ['push_subscriptions', 'userId', 'user', 'CASCADE'],
        ['prompt_answers', 'executiveId', 'executives', 'CASCADE'],
        ['prompt_answers', 'userId', 'user', 'SET NULL'],
        ['prompt_answers', 'driverId', 'drivers', 'SET NULL'],
        ['approval_delegations', 'executiveId', 'executives', 'CASCADE'],
        ['approval_delegations', 'userId', 'user', 'CASCADE'],
        ['approval_delegations', 'createdById', 'user', 'SET NULL']
    ] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = fk[1] || '_' || fk[2] || '_fkey') THEN
            EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I("id") ON DELETE %s ON UPDATE CASCADE',
                fk[1], fk[1] || '_' || fk[2] || '_fkey', fk[2], fk[3], fk[4]);
        END IF;
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_one_person') THEN
        ALTER TABLE "expenses" ADD CONSTRAINT "expenses_one_person" CHECK ("spentByUserId" IS NULL OR "spentByDriverId" IS NULL);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'journey_segments_delay') THEN
        ALTER TABLE "journey_segments" ADD CONSTRAINT "journey_segments_delay" CHECK ("delayMinutes" BETWEEN 0 AND 2880);
    END IF;
END $$;
