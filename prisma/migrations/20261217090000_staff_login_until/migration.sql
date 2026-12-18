-- A staff login for a few days: somebody from outside who drives while the usual driver is away.
-- staff_access."validUntil": the last day (IST date) the login opens the app and Telegram, chosen by the
--   Global Administrator. Empty = no end, as every login before this. Nothing else changes, and nothing
--   is removed when the day has passed: the person, their trips and their login stay. Safe to run twice.

ALTER TABLE "staff_access" ADD COLUMN IF NOT EXISTS "validUntil" DATE;
