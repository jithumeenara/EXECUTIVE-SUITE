-- AlterTable
ALTER TABLE "journeys" ADD COLUMN     "actualArrival" TIMESTAMP(3),
ADD COLUMN     "actualDeparture" TIMESTAMP(3),
ADD COLUMN     "averageSpeedKmh" DOUBLE PRECISION,
ADD COLUMN     "distanceKm" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "programme_attachments" (
    "id" UUID NOT NULL,
    "programmeId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "programme_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "programme_attachments_storageKey_key" ON "programme_attachments"("storageKey");

-- CreateIndex
CREATE INDEX "programme_attachments_programmeId_idx" ON "programme_attachments"("programmeId");

-- AddForeignKey
ALTER TABLE "programme_attachments" ADD CONSTRAINT "programme_attachments_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
