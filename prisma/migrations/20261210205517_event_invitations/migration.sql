-- CreateEnum
CREATE TYPE "EventInvitationStatus" AS ENUM ('RECEIVED', 'CONSIDERING', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "EventInvitationChannel" AS ENUM ('LETTER', 'EMAIL', 'PHONE', 'IN_PERSON', 'OTHER');

-- CreateTable
CREATE TABLE "event_invitations" (
    "id" UUID NOT NULL,
    "executiveId" UUID NOT NULL,
    "receivedOn" DATE NOT NULL,
    "channel" "EventInvitationChannel" NOT NULL DEFAULT 'LETTER',
    "reference" TEXT,
    "fromName" TEXT NOT NULL,
    "organisation" TEXT,
    "contactPhone" TEXT,
    "eventTitle" TEXT NOT NULL,
    "eventStart" TIMESTAMP(3),
    "eventEnd" TIMESTAMP(3),
    "venueId" UUID,
    "place" TEXT,
    "replyBy" DATE,
    "status" "EventInvitationStatus" NOT NULL DEFAULT 'RECEIVED',
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "programmeId" UUID,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "event_invitations_programmeId_key" ON "event_invitations"("programmeId");

-- CreateIndex
CREATE INDEX "event_invitations_executiveId_status_idx" ON "event_invitations"("executiveId", "status");

-- CreateIndex
CREATE INDEX "event_invitations_eventStart_idx" ON "event_invitations"("eventStart");

-- AddForeignKey
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_executiveId_fkey" FOREIGN KEY ("executiveId") REFERENCES "executives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "venues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
