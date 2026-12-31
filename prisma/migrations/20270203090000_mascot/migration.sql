-- The mascot on the dashboard (owner, 30 Dec 2026): each login switches it on or off for itself
-- ("mascot"), and the Global Admin decides which logins may have it ("mascotAllowed"). Both start on.

ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "mascot" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "mascotAllowed" BOOLEAN NOT NULL DEFAULT true;

-- How messages address the member may be a word of the office's own, such as "Comrade": kept as
-- "own:<Malayalam>|<English>" (src/lib/honorific.ts). The check only grows: every row there is keeps its value.
DO $$ BEGIN
  ALTER TABLE "member" DROP CONSTRAINT IF EXISTS "member_honorific_check";
  ALTER TABLE "member" ADD CONSTRAINT "member_honorific_check"
    CHECK ("honorific" IN ('sir', 'madam') OR "honorific" ~ '^own:[^|<>{}&]{1,30}[|][^|<>{}&]{1,30}$');
END $$;
-- Safe to run twice.
