-- Telegram, update 7 (steps 9 to 11): a question nobody answered is asked again and then the PAs are
-- told; the live location of somebody going along, only while they share it; clearing of a chat, as
-- chosen for each person. Nothing is taken away. Safe to run twice.

ALTER TABLE "alerts" ADD COLUMN IF NOT EXISTS "toldAt" TIMESTAMP(3);
ALTER TABLE "alert_deliveries" ADD COLUMN IF NOT EXISTS "askedAgain" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "alert_deliveries" ADD COLUMN IF NOT EXISTS "askedAt" TIMESTAMP(3);

ALTER TABLE "telegram_links" ADD COLUMN IF NOT EXISTS "clearAfter" VARCHAR(10) NOT NULL DEFAULT 'never';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'telegram_links_clear_check') THEN
    ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_clear_check" CHECK ("clearAfter" IN ('never', 'day', 'three', 'five'));
  END IF;
END $$;

-- The number of a message in a chat that is cleared, never its words. Gone after two days.
CREATE TABLE IF NOT EXISTS "telegram_messages" (
  "chatId" TEXT NOT NULL,
  "messageId" INTEGER NOT NULL,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "telegram_messages_pkey" PRIMARY KEY ("chatId", "messageId")
);
CREATE INDEX IF NOT EXISTS "telegram_messages_at_idx" ON "telegram_messages" ("at");

-- Only the last place of a chat that shares now: no way is kept. Ends with the sharing or the day.
CREATE TABLE IF NOT EXISTS "live_places" (
  "linkId" UUID NOT NULL,
  "messageId" INTEGER NOT NULL,
  "placeSealed" TEXT NOT NULL,
  "seenAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "live_places_pkey" PRIMARY KEY ("linkId")
);
CREATE INDEX IF NOT EXISTS "live_places_endsAt_idx" ON "live_places" ("endsAt");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'live_places_linkId_fkey') THEN
    ALTER TABLE "live_places" ADD CONSTRAINT "live_places_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "telegram_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
