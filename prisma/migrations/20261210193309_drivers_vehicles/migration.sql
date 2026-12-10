-- AlterTable
ALTER TABLE "journey_segments" ADD COLUMN     "driverId" UUID,
ADD COLUMN     "driverPhoneSealed" TEXT,
ADD COLUMN     "vehicleId" UUID;

-- CreateTable
CREATE TABLE "drivers" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phoneSealed" TEXT,
    "licenceNumberSealed" TEXT,
    "licenceExpiry" DATE,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "drivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "registration" TEXT NOT NULL,
    "model" TEXT,
    "seats" INTEGER,
    "owner" TEXT,
    "insuranceExpiry" DATE,
    "fitnessExpiry" DATE,
    "pucExpiry" DATE,
    "permitExpiry" DATE,
    "defaultDriverId" UUID,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "drivers_active_name_idx" ON "drivers"("active", "name");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_registration_key" ON "vehicles"("registration");

-- CreateIndex
CREATE INDEX "vehicles_active_registration_idx" ON "vehicles"("active", "registration");

-- CreateIndex
CREATE INDEX "journey_segments_driverId_idx" ON "journey_segments"("driverId");

-- CreateIndex
CREATE INDEX "journey_segments_vehicleId_idx" ON "journey_segments"("vehicleId");

-- AddForeignKey
ALTER TABLE "journey_segments" ADD CONSTRAINT "journey_segments_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journey_segments" ADD CONSTRAINT "journey_segments_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_defaultDriverId_fkey" FOREIGN KEY ("defaultDriverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
