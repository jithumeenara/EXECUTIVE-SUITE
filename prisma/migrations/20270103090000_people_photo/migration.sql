-- A photo of somebody in the people's list (owner, 25 Dec 2026). It is the same kind of file as the
-- member's photo: a random name under UPLOAD_DIR, re-encoded, served only after sign-in. Somebody with
-- a login keeps the photo on the login ("user"."photoKey"), so there is one photo of each person.
-- Safe to run twice.
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "photoKey" TEXT;
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "photoType" TEXT;
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "photoAt" TIMESTAMP(3);
