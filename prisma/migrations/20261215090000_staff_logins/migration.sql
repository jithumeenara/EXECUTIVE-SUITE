-- Staff logins (Settings → Staff → the person): a Driver row may have a login; the "staff" role sees
-- what its StaffAccess row allows; categories carry the first values.

-- CreateEnum
CREATE TYPE "ScheduleRange" AS ENUM ('TODAY', 'TODAY_TOMORROW', 'ALL');

-- CreateEnum
CREATE TYPE "TravelScope" AS ENUM ('OWN', 'ALL');

-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "userId" TEXT;

-- AlterTable
ALTER TABLE "staff_categories" ADD COLUMN     "accessContacts" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "accessMarkProgrammes" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "accessMarkTrips" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "accessRange" "ScheduleRange" NOT NULL DEFAULT 'TODAY',
ADD COLUMN     "accessTravel" "TravelScope" NOT NULL DEFAULT 'OWN',
ADD COLUMN     "accessWorksAsPa" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "staff_access" (
    "userId" TEXT NOT NULL,
    "range" "ScheduleRange" NOT NULL,
    "travel" "TravelScope" NOT NULL,
    "markTrips" BOOLEAN NOT NULL,
    "markProgrammes" BOOLEAN NOT NULL,
    "seeContacts" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_access_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "staff_access_executives" (
    "userId" TEXT NOT NULL,
    "executiveId" UUID NOT NULL,

    CONSTRAINT "staff_access_executives_pkey" PRIMARY KEY ("userId","executiveId")
);

-- CreateIndex
CREATE INDEX "staff_access_executives_executiveId_idx" ON "staff_access_executives"("executiveId");

-- CreateIndex
CREATE UNIQUE INDEX "drivers_userId_key" ON "drivers"("userId");

-- AddForeignKey
ALTER TABLE "staff_access" ADD CONSTRAINT "staff_access_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_access_executives" ADD CONSTRAINT "staff_access_executives_userId_fkey" FOREIGN KEY ("userId") REFERENCES "staff_access"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_access_executives" ADD CONSTRAINT "staff_access_executives_executiveId_fkey" FOREIGN KEY ("executiveId") REFERENCES "executives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

