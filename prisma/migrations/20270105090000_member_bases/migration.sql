-- More than one home and more than one office (DECISIONS 47): a list of the member's own places in
-- place of one home and one office on the member's row. The home and office filled in before are
-- copied into the list, the nights noted "home" or "office" are tied to them, and the one a day
-- usually starts from is kept. "endedAt": taken off the list, kept for old nights and trips.
-- The old columns stay as they are and are not read any more. Safe to run twice.

CREATE TABLE IF NOT EXISTS "member_bases" (
  "id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "label" VARCHAR(60) NOT NULL DEFAULT '',
  "placeId" UUID NOT NULL,
  "endedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" TEXT,
  CONSTRAINT "member_bases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_bases_kind_check" CHECK ("kind" IN ('home', 'office'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "member_bases_placeId_key" ON "member_bases"("placeId");
-- Two of one kind on the list never have the same name.
CREATE UNIQUE INDEX IF NOT EXISTS "member_bases_live_name_key" ON "member_bases"("kind", lower("label")) WHERE "endedAt" IS NULL;

ALTER TABLE "member" ADD COLUMN IF NOT EXISTS "startBaseId" UUID;
ALTER TABLE "night_stays" ADD COLUMN IF NOT EXISTS "baseId" UUID;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_bases_placeId_fkey') THEN
    ALTER TABLE "member_bases" ADD CONSTRAINT "member_bases_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_bases_updatedById_fkey') THEN
    ALTER TABLE "member_bases" ADD CONSTRAINT "member_bases_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_startBaseId_fkey') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_startBaseId_fkey" FOREIGN KEY ("startBaseId") REFERENCES "member_bases"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'night_stays_baseId_fkey') THEN
    ALTER TABLE "night_stays" ADD CONSTRAINT "night_stays_baseId_fkey" FOREIGN KEY ("baseId") REFERENCES "member_bases"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Only while the list is still empty, so that running it again brings nothing back.
INSERT INTO "member_bases" ("id", "kind", "placeId", "updatedById")
SELECT uuidv7(), x."kind", x."placeId", m."updatedById"
FROM "member" m CROSS JOIN LATERAL (VALUES ('home', m."homePlaceId"), ('office', m."officePlaceId")) AS x("kind", "placeId")
WHERE m."id" = 1 AND x."placeId" IS NOT NULL AND NOT (x."kind" = 'office' AND m."officePlaceId" IS NOT DISTINCT FROM m."homePlaceId")
  AND NOT EXISTS (SELECT 1 FROM "member_bases");

UPDATE "member" m SET "startBaseId" = b."id" FROM "member_bases" b
WHERE m."id" = 1 AND m."startBaseId" IS NULL AND b."kind" = m."dayStart" AND b."label" = '' AND b."endedAt" IS NULL;

UPDATE "night_stays" n SET "baseId" = b."id" FROM "member_bases" b
WHERE n."baseId" IS NULL AND n."kind" = b."kind" AND b."label" = '' AND b."endedAt" IS NULL;
