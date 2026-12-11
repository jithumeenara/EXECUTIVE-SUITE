-- Programme contacts: several people to call per programme, phones sealed by the app.
-- The old organiser columns held plain phone numbers. The app must seal a phone, so this
-- migration stops if any programme still has one (move them by hand into the new contacts first).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "programmes" WHERE "organiserPhone" IS NOT NULL AND btrim("organiserPhone") <> '') THEN
    RAISE EXCEPTION 'Programmes still hold organiser phone numbers. Add them as programme contacts in the app (phones are sealed there), clear "organiserPhone", then run the migration again.';
  END IF;
END $$;

-- CreateTable
CREATE TABLE "programme_contacts" (
    "id" UUID NOT NULL,
    "programmeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "phoneSealed" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "programme_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "programme_contacts_programmeId_position_key" ON "programme_contacts"("programmeId", "position");

-- AddForeignKey
ALTER TABLE "programme_contacts" ADD CONSTRAINT "programme_contacts_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Organiser names (no phones) become the first contact.
INSERT INTO "programme_contacts" ("id", "programmeId", "position", "name", "role")
SELECT gen_random_uuid(), "id", 0, left(btrim("organiserName"), 120), 'Organiser'
FROM "programmes"
WHERE "organiserName" IS NOT NULL AND btrim("organiserName") <> '';

-- AlterTable
ALTER TABLE "programmes" DROP COLUMN "organiserName",
DROP COLUMN "organiserPhone";
