-- How the bot and messages address the member (owner, 24 Dec; DECISIONS.md 11): "sir" (സാർ) or
-- "madam" (മാഡം), chosen in Settings -> Member and term. Existing rows get "sir", the default.
-- Safe to run twice.

ALTER TABLE "member" ADD COLUMN IF NOT EXISTS "honorific" TEXT NOT NULL DEFAULT 'sir';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_honorific_check') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_honorific_check" CHECK ("honorific" IN ('sir', 'madam'));
  END IF;
END $$;
