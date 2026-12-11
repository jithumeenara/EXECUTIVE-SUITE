-- Only one Global Administrator (role superadmin) among accounts that are not deleted.
-- The role moves only by hand-over (the old one is demoted first, in the same transaction).
CREATE UNIQUE INDEX "one_global_admin" ON "user" ((true)) WHERE "role" = 'superadmin' AND "deletedAt" IS NULL;

-- Invitations for that role are void.
UPDATE "invitations" SET "revokedAt" = now() WHERE "role" = 'superadmin' AND "acceptedAt" IS NULL AND "revokedAt" IS NULL;
