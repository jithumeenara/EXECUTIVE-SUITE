-- Live location through Telegram ("Share My Live Location").
-- live_locations: the last position of somebody who is sharing now with the bot: the executive, a
--   person of the day or the driver. One row for a chat, written over by each new position and removed
--   when the sharing or the trip is over, so there is never a trail. The position is sealed text
--   (AES-256-GCM). Nobody's business data: it goes with the account, the staff row or the executive.
-- Only a new table: nothing that exists is altered. Safe to run twice.

CREATE TABLE IF NOT EXISTS "live_locations" (
    "id" UUID NOT NULL,
    "chatId" TEXT NOT NULL,
    "messageId" INTEGER NOT NULL,
    "executiveId" UUID NOT NULL,
    "userId" TEXT,
    "driverId" UUID,
    "role" VARCHAR(8) NOT NULL,
    "positionSealed" TEXT NOT NULL,
    "accuracyM" INTEGER,
    "sharedAt" TIMESTAMP(3) NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "live_locations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "live_locations_one_person" CHECK (("userId" IS NULL) <> ("driverId" IS NULL)),
    CONSTRAINT "live_locations_role" CHECK ("role" IN ('self', 'with', 'driver'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "live_locations_chatId_key" ON "live_locations"("chatId");
CREATE INDEX IF NOT EXISTS "live_locations_executiveId_idx" ON "live_locations"("executiveId");
CREATE INDEX IF NOT EXISTS "live_locations_userId_idx" ON "live_locations"("userId");
CREATE INDEX IF NOT EXISTS "live_locations_driverId_idx" ON "live_locations"("driverId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'live_locations_executiveId_fkey') THEN
        ALTER TABLE "live_locations" ADD CONSTRAINT "live_locations_executiveId_fkey" FOREIGN KEY ("executiveId") REFERENCES "executives"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'live_locations_userId_fkey') THEN
        ALTER TABLE "live_locations" ADD CONSTRAINT "live_locations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'live_locations_driverId_fkey') THEN
        ALTER TABLE "live_locations" ADD CONSTRAINT "live_locations_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
