-- A sitting of the member's house on the schedule (owner, 26 Dec 2026): the assembly beside
-- Parliament, and whether the member's own messages wait until the sitting is over.
-- Safe to run twice.
ALTER TABLE "programmes" ADD COLUMN IF NOT EXISTS "quiet" BOOLEAN NOT NULL DEFAULT false;

INSERT INTO "programme_kinds" ("code", "position") VALUES ('assembly', 15) ON CONFLICT ("code") DO NOTHING;
