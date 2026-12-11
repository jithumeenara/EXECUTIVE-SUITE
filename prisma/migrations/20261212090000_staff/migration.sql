-- Phase B: one Staff list. Designation for office staff; staff without a login (drivers and
-- others) in "drivers" with a designation, isDriver and personal/relief; Telegram links for them.

ALTER TABLE "staff_profiles" ADD COLUMN "designation" VARCHAR(60);

CREATE TYPE "DriverKind" AS ENUM ('PERSONAL', 'RELIEF');

ALTER TABLE "drivers"
  ADD COLUMN "designation" VARCHAR(60),
  ADD COLUMN "isDriver" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "kind" "DriverKind" NOT NULL DEFAULT 'PERSONAL';

CREATE TABLE "driver_telegram_links" (
    "id" UUID NOT NULL,
    "driverId" UUID NOT NULL,
    "chatId" TEXT NOT NULL,
    "telegramUserId" TEXT NOT NULL,
    "username" TEXT,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_telegram_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "driver_telegram_links_driverId_key" ON "driver_telegram_links"("driverId");
CREATE UNIQUE INDEX "driver_telegram_links_chatId_key" ON "driver_telegram_links"("chatId");

ALTER TABLE "driver_telegram_links" ADD CONSTRAINT "driver_telegram_links_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
