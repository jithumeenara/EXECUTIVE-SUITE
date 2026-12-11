-- CreateTable
CREATE TABLE "worker_heartbeats" (
    "name" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "beatAt" TIMESTAMP(3) NOT NULL,
    "detail" TEXT,

    CONSTRAINT "worker_heartbeats_pkey" PRIMARY KEY ("name")
);
