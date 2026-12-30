-- The office leader (owner, 27 Dec 2026): one person of the list, marked by the Global Admin, who is told
-- after "arrived" and "left" and asked to remind. A new column, and never more than one.
-- Safe to run twice.
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "officeLeader" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS "people_one_office_leader" ON "people" ("officeLeader") WHERE "officeLeader";
