-- AlterTable
ALTER TABLE "notifications"
    ADD COLUMN "template" TEXT,
    ADD COLUMN "next_attempt_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "notifications_channel_status_next_attempt_at_idx"
    ON "notifications"("channel", "status", "next_attempt_at");
