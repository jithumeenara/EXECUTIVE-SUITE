-- Who may add the login of the MP or MLA (owner, 30 Dec 2026): a third tick on each login, set by the Global Admin
-- only. Nobody has it until it is ticked. Safe to run twice.
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "addsMember" BOOLEAN NOT NULL DEFAULT false;
