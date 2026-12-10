-- CreateEnum
CREATE TYPE "AssignmentRole" AS ENUM ('PRIMARY', 'BACKUP');

-- CreateTable
CREATE TABLE "executive_assignments" (
    "id" UUID NOT NULL,
    "executiveId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "AssignmentRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "executive_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "executive_assignments_userId_idx" ON "executive_assignments"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "executive_assignments_executiveId_userId_key" ON "executive_assignments"("executiveId", "userId");

-- AddForeignKey
ALTER TABLE "executive_assignments" ADD CONSTRAINT "executive_assignments_executiveId_fkey" FOREIGN KEY ("executiveId") REFERENCES "executives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "executive_assignments" ADD CONSTRAINT "executive_assignments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- At most one primary PA per executive.
CREATE UNIQUE INDEX "executive_assignments_one_primary" ON "executive_assignments"("executiveId") WHERE "role" = 'PRIMARY';

-- Keep today's access when upgrading: until now every PA saw every executive.
-- Existing PAs become backup PAs of existing executives; administrators can then narrow this down.
INSERT INTO "executive_assignments" ("id", "executiveId", "userId", "role")
SELECT gen_random_uuid(), e."id", u."id", 'BACKUP'
FROM "executives" e CROSS JOIN "user" u
WHERE u."role" = 'pa'
ON CONFLICT DO NOTHING;
