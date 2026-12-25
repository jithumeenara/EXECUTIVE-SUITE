-- What the app opens with for a login: the dashboard or Today (owner, 25 Dec 2026). Chosen by the
-- person under Settings. Safe to run twice.
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "homeView" VARCHAR(12) NOT NULL DEFAULT 'dashboard';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_home_view_check') THEN
    ALTER TABLE "user" ADD CONSTRAINT "user_home_view_check" CHECK ("homeView" IN ('dashboard', 'today'));
  END IF;
END $$;
