-- CreateEnum
CREATE TYPE "ChangeRequestKind" AS ENUM ('RESCHEDULE', 'CANCEL');

-- CreateEnum
CREATE TYPE "ChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "programme_change_requests" (
    "id" UUID NOT NULL,
    "programmeId" UUID NOT NULL,
    "kind" "ChangeRequestKind" NOT NULL,
    "status" "ChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "before" JSONB NOT NULL,
    "proposed" JSONB,
    "reason" TEXT NOT NULL,
    "clashes" JSONB,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "programme_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "programme_change_requests_programmeId_status_idx" ON "programme_change_requests"("programmeId", "status");

-- CreateIndex
CREATE INDEX "programme_change_requests_status_createdAt_idx" ON "programme_change_requests"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "programme_change_requests" ADD CONSTRAINT "programme_change_requests_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programme_change_requests" ADD CONSTRAINT "programme_change_requests_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programme_change_requests" ADD CONSTRAINT "programme_change_requests_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
