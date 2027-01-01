-- The mascot is off for everybody until the Global Admin ticks a login (owner, 31 Dec 2026): new logins start without
-- it, and the ones there are lose it once, because until now all of them had it without being chosen. Nothing else of a
-- login changes: whoever hid it for themselves keeps that choice.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'user' AND column_name = 'mascotAllowed' AND column_default = 'true') THEN
    UPDATE "user" SET "mascotAllowed" = false WHERE "mascotAllowed" = true;
    ALTER TABLE "user" ALTER COLUMN "mascotAllowed" SET DEFAULT false;
  END IF;
END $$;
-- Safe to run twice: the second time the default is false already, and nobody chosen since is touched.
