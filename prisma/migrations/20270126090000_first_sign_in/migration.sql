-- The first sign-in with a password somebody else gave (owner, 30 Dec 2026): "passwordGiven" while the person has
-- not chosen their own, "asksFirst" until they answered the questions after signing in. Logins there are now are not
-- asked. Safe to run twice.
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "passwordGiven" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "asksFirst" BOOLEAN NOT NULL DEFAULT false;
