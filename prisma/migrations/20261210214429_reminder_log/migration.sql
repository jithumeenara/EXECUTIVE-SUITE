-- CreateTable
CREATE TABLE "reminder_log" (
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_log_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "reminder_log_sentAt_idx" ON "reminder_log"("sentAt");
