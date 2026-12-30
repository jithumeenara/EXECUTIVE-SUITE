-- 1. "programme_viewers": who sees a private programme besides the MP or MLA (owner, 30 Dec 2026): a login or a person
--    of the list, never both. Those that are there already keep the login that added them.
-- 2. A night can be "private": no place is kept.
-- 3. Funds, officers and places that were used are taken off the list for good ("removedAt"); old works and
--    programmes keep the name.
-- Safe to run twice.
CREATE TABLE IF NOT EXISTS "programme_viewers" (
  "id" UUID NOT NULL,
  "programmeId" UUID NOT NULL,
  "userId" TEXT,
  "personId" UUID,
  "addedById" TEXT,
  "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "programme_viewers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "programme_viewers_programmeId_userId_key" ON "programme_viewers" ("programmeId", "userId");
CREATE UNIQUE INDEX IF NOT EXISTS "programme_viewers_programmeId_personId_key" ON "programme_viewers" ("programmeId", "personId");
CREATE INDEX IF NOT EXISTS "programme_viewers_userId_idx" ON "programme_viewers" ("userId");
CREATE INDEX IF NOT EXISTS "programme_viewers_personId_idx" ON "programme_viewers" ("personId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_viewers_who_check') THEN
    ALTER TABLE "programme_viewers" ADD CONSTRAINT "programme_viewers_who_check" CHECK (("userId" IS NULL) <> ("personId" IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_viewers_programmeId_fkey') THEN
    ALTER TABLE "programme_viewers" ADD CONSTRAINT "programme_viewers_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_viewers_userId_fkey') THEN
    ALTER TABLE "programme_viewers" ADD CONSTRAINT "programme_viewers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programme_viewers_personId_fkey') THEN
    ALTER TABLE "programme_viewers" ADD CONSTRAINT "programme_viewers_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
INSERT INTO "programme_viewers" ("id", "programmeId", "userId", "addedById")
SELECT gen_random_uuid(), p."id", u."id", u."id" FROM "programmes" p JOIN "user" u ON u."id" = p."createdById"
WHERE p."kind" = 'private' AND NOT EXISTS (SELECT 1 FROM "programme_viewers" v WHERE v."programmeId" = p."id")
ON CONFLICT DO NOTHING;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'night_stays_kind_check' AND pg_get_constraintdef(oid) LIKE '%private%') THEN
    ALTER TABLE "night_stays" DROP CONSTRAINT IF EXISTS "night_stays_kind_check";
    ALTER TABLE "night_stays" ADD CONSTRAINT "night_stays_kind_check" CHECK ("kind" IN ('home', 'office', 'away', 'private'));
  END IF;
  -- Nothing that says where may stand on a private night.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'night_stays_private_check') THEN
    ALTER TABLE "night_stays" ADD CONSTRAINT "night_stays_private_check" CHECK ("kind" <> 'private' OR ("placeId" IS NULL AND "baseId" IS NULL AND "note" IS NULL));
  END IF;
END $$;

ALTER TABLE "funds" ADD COLUMN IF NOT EXISTS "removedAt" TIMESTAMP(3);
ALTER TABLE "officers" ADD COLUMN IF NOT EXISTS "removedAt" TIMESTAMP(3);
ALTER TABLE "places" ADD COLUMN IF NOT EXISTS "removedAt" TIMESTAMP(3);
