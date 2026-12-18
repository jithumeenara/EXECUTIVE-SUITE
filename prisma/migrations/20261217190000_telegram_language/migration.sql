-- The language of a person's Telegram messages: 'ml', 'en' or 'both'.
-- user.telegramLanguage: chosen by the person (Settings -> Telegram) or, for a staff login, by the office;
--   NULL = the app language (user.locale).
-- drivers.telegramLanguage: staff without a login, set by the office; NULL = both languages.
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "telegramLanguage" VARCHAR(4);
ALTER TABLE "drivers" ADD COLUMN IF NOT EXISTS "telegramLanguage" VARCHAR(4);

DO $$ BEGIN
  ALTER TABLE "user" ADD CONSTRAINT "user_telegramLanguage_check" CHECK ("telegramLanguage" IN ('ml', 'en', 'both'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "drivers" ADD CONSTRAINT "drivers_telegramLanguage_check" CHECK ("telegramLanguage" IN ('ml', 'en', 'both'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
