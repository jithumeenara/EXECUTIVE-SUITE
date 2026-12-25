-- Phase 8: alerts (REBUILD.md 7). One row per alert with a unique key (nothing is sent twice), one
-- delivery per person, the open "another time" question, Telegram links and one-time codes, browsers
-- for web push, the worker's heartbeat; on a login which alerts it gets and its quiet hours; on a
-- person without a login the language of Telegram. Only new tables and columns with defaults: nothing
-- existing is removed. Safe to run twice.

DO $$ BEGIN
  -- The Global Admin's own login gets no alerts until they choose so.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user' AND column_name = 'alertLabel') THEN
    ALTER TABLE "user" ADD COLUMN "alertLabel" TEXT NOT NULL DEFAULT 'pa';
    UPDATE "user" SET "alertLabel" = 'none' WHERE "role" = 'superadmin';
  END IF;
END $$;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "quietFrom" INTEGER;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "quietUntil" INTEGER;
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "locale" VARCHAR(5) NOT NULL DEFAULT 'ml';

CREATE TABLE IF NOT EXISTS "alerts" (
    "id" UUID NOT NULL,
    "key" VARCHAR(200) NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "programmeId" UUID,
    "workId" UUID,
    "fundId" UUID,
    "todoId" UUID,
    "facts" JSONB NOT NULL,
    "sendFrom" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'open',
    "answer" VARCHAR(20),
    "answerValue" INTEGER,
    "answeredAt" TIMESTAMP(3),
    "answeredById" TEXT,
    "answeredByPersonId" UUID,
    "answeredName" TEXT,
    "answeredVia" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "alert_deliveries" (
    "id" UUID NOT NULL,
    "alertId" UUID NOT NULL,
    "userId" TEXT,
    "personId" UUID,
    "sendFrom" TIMESTAMP(3) NOT NULL,
    "chatId" TEXT,
    "messageId" INTEGER,
    "sentAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "shownState" TEXT NOT NULL DEFAULT 'open',
    "editTries" INTEGER NOT NULL DEFAULT 0,
    "pushedAt" TIMESTAMP(3),
    "pushTries" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "alert_questions" (
    "chatId" TEXT NOT NULL,
    "alertId" UUID NOT NULL,
    "deliveryId" UUID NOT NULL,
    "unit" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_questions_pkey" PRIMARY KEY ("chatId")
);

CREATE TABLE IF NOT EXISTS "telegram_links" (
    "id" UUID NOT NULL,
    "userId" TEXT,
    "personId" UUID,
    "chatId" TEXT NOT NULL,
    "telegramUserId" TEXT NOT NULL,
    "username" VARCHAR(64),
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "refusedAt" TIMESTAMP(3),
    "testSentAt" TIMESTAMP(3),
    "testOkAt" TIMESTAMP(3),

    CONSTRAINT "telegram_links_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "telegram_codes" (
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telegram_codes_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE IF NOT EXISTS "push_subscriptions" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "endpointHash" TEXT NOT NULL,
    "sealed" TEXT NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "lastSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "worker_heartbeats" (
    "name" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "beatAt" TIMESTAMP(3) NOT NULL,
    "detail" VARCHAR(200) NOT NULL,

    CONSTRAINT "worker_heartbeats_pkey" PRIMARY KEY ("name")
);

CREATE UNIQUE INDEX IF NOT EXISTS "alerts_key_key" ON "alerts"("key");
CREATE INDEX IF NOT EXISTS "alerts_state_sendFrom_idx" ON "alerts"("state", "sendFrom");
CREATE INDEX IF NOT EXISTS "alerts_programmeId_idx" ON "alerts"("programmeId");
CREATE INDEX IF NOT EXISTS "alerts_workId_idx" ON "alerts"("workId");
CREATE INDEX IF NOT EXISTS "alert_deliveries_sentAt_sendFrom_idx" ON "alert_deliveries"("sentAt", "sendFrom");
CREATE UNIQUE INDEX IF NOT EXISTS "alert_deliveries_alertId_userId_key" ON "alert_deliveries"("alertId", "userId");
CREATE UNIQUE INDEX IF NOT EXISTS "alert_deliveries_alertId_personId_key" ON "alert_deliveries"("alertId", "personId");
CREATE UNIQUE INDEX IF NOT EXISTS "telegram_links_userId_key" ON "telegram_links"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "telegram_links_personId_key" ON "telegram_links"("personId");
CREATE UNIQUE INDEX IF NOT EXISTS "telegram_links_chatId_key" ON "telegram_links"("chatId");
CREATE UNIQUE INDEX IF NOT EXISTS "telegram_codes_codeHash_key" ON "telegram_codes"("codeHash");
CREATE UNIQUE INDEX IF NOT EXISTS "push_subscriptions_endpointHash_key" ON "push_subscriptions"("endpointHash");
CREATE INDEX IF NOT EXISTS "push_subscriptions_userId_idx" ON "push_subscriptions"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "one_executive_login" ON "user"("alertLabel") WHERE "alertLabel" = 'executive';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_deliveries_alertId_fkey') THEN
    ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_deliveries_userId_fkey') THEN
    ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_deliveries_personId_fkey') THEN
    ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_questions_alertId_fkey') THEN
    ALTER TABLE "alert_questions" ADD CONSTRAINT "alert_questions_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_questions_deliveryId_fkey') THEN
    ALTER TABLE "alert_questions" ADD CONSTRAINT "alert_questions_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "alert_deliveries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'telegram_links_userId_fkey') THEN
    ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'telegram_links_personId_fkey') THEN
    ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'telegram_codes_userId_fkey') THEN
    ALTER TABLE "telegram_codes" ADD CONSTRAINT "telegram_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_subscriptions_userId_fkey') THEN
    ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_alert_label_check') THEN
    ALTER TABLE "user" ADD CONSTRAINT "user_alert_label_check" CHECK ("alertLabel" IN ('executive', 'pa', 'none'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_quiet_check') THEN
    ALTER TABLE "user" ADD CONSTRAINT "user_quiet_check" CHECK (("quietFrom" IS NULL AND "quietUntil" IS NULL) OR ("quietFrom" BETWEEN 0 AND 1439 AND "quietUntil" BETWEEN 0 AND 1439 AND "quietFrom" <> "quietUntil"));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_locale_check') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_locale_check" CHECK ("locale" IN ('ml', 'en'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alerts_state_check') THEN
    ALTER TABLE "alerts" ADD CONSTRAINT "alerts_state_check" CHECK ("state" IN ('open', 'answered', 'closed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alerts_value_check') THEN
    ALTER TABLE "alerts" ADD CONSTRAINT "alerts_value_check" CHECK ("answerValue" IS NULL OR "answerValue" BETWEEN 1 AND 720);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_deliveries_who_check') THEN
    ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_who_check" CHECK (("userId" IS NULL) <> ("personId" IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'telegram_links_who_check') THEN
    ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_who_check" CHECK (("userId" IS NULL) <> ("personId" IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_questions_unit_check') THEN
    ALTER TABLE "alert_questions" ADD CONSTRAINT "alert_questions_unit_check" CHECK ("unit" IN ('minutes', 'days'));
  END IF;
END $$;
