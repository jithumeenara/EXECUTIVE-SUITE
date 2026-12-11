-- Language preference for the app, Telegram messages and alerts ("en" or "ml").
ALTER TABLE "user" ADD COLUMN "locale" VARCHAR(5) NOT NULL DEFAULT 'en';
ALTER TABLE "user" ADD CONSTRAINT "user_locale_check" CHECK ("locale" IN ('en', 'ml'));
