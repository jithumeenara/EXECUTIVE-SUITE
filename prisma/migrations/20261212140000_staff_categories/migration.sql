-- Staff categories (System configuration): Driver, Gunman, PA, Office assistant to start with.
-- Existing designations become categories, so nothing typed so far is lost.

-- CreateTable
CREATE TABLE "staff_categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "nameMl" VARCHAR(60),
    "licenceLabel" VARCHAR(40),
    "licenceLabelMl" VARCHAR(60),
    "drives" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_categories_name_key" ON "staff_categories"("name");

-- The starting list.
INSERT INTO "staff_categories" ("id", "name", "nameMl", "licenceLabel", "licenceLabelMl", "drives", "updatedAt") VALUES
    (gen_random_uuid(), 'Driver', 'ഡ്രൈവർ', 'Driving licence', 'ഡ്രൈവിംഗ് ലൈസൻസ്', true, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'Gunman', 'ഗൺമാൻ', 'Arms licence', 'ആയുധ ലൈസൻസ്', false, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'PA', 'PA', NULL, NULL, false, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'Office assistant', 'ഓഫീസ് അസിസ്റ്റന്റ്', NULL, NULL, false, CURRENT_TIMESTAMP);

-- Designations typed so far that are not in the list yet.
INSERT INTO "staff_categories" ("id", "name", "updatedAt")
SELECT gen_random_uuid(), d, CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT left(trim("designation"), 40) AS d FROM "drivers" WHERE trim(coalesce("designation", '')) <> ''
    UNION
    SELECT DISTINCT left(trim("designation"), 40) FROM "staff_profiles" WHERE trim(coalesce("designation", '')) <> ''
) n
WHERE NOT EXISTS (SELECT 1 FROM "staff_categories" c WHERE lower(c."name") = lower(n.d))
ON CONFLICT ("name") DO NOTHING;

-- AlterTable
ALTER TABLE "drivers" ADD COLUMN "categoryId" UUID;
ALTER TABLE "staff_profiles" ADD COLUMN "categoryId" UUID;

-- Each person gets the category of their designation; drivers without one become "Driver".
UPDATE "drivers" d SET "categoryId" = c."id"
FROM "staff_categories" c
WHERE trim(coalesce(d."designation", '')) <> '' AND lower(c."name") = lower(left(trim(d."designation"), 40));
UPDATE "drivers" SET "categoryId" = (SELECT "id" FROM "staff_categories" WHERE "name" = 'Driver')
WHERE "categoryId" IS NULL AND "isDriver";
-- A category made from a driver's designation (e.g. "Senior driver") is a driving category.
UPDATE "staff_categories" c SET "drives" = true, "licenceLabel" = 'Driving licence', "licenceLabelMl" = 'ഡ്രൈവിംഗ് ലൈസൻസ്'
WHERE c."name" NOT IN ('Driver', 'Gunman', 'PA', 'Office assistant')
  AND EXISTS (SELECT 1 FROM "drivers" d WHERE d."categoryId" = c."id" AND d."isDriver");
UPDATE "drivers" d SET "isDriver" = c."drives" FROM "staff_categories" c WHERE d."categoryId" = c."id";
UPDATE "staff_profiles" p SET "categoryId" = c."id"
FROM "staff_categories" c
WHERE trim(coalesce(p."designation", '')) <> '' AND lower(c."name") = lower(left(trim(p."designation"), 40));

ALTER TABLE "drivers" DROP COLUMN "designation";
ALTER TABLE "staff_profiles" DROP COLUMN "designation";

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "staff_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "staff_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
