-- Review only. Not a build step. Use only with separate database approval.
-- Adds empty tables only. No backfill. Do not combine with db push.
BEGIN;
CREATE TABLE "CampaignExecution" (
  "campaignId" TEXT PRIMARY KEY REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "planId" TEXT NOT NULL UNIQUE REFERENCES "StudioPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "snapshot" TEXT NOT NULL,
  "zone" TEXT NOT NULL,
  "board" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CampaignExecution_updatedAt_idx" ON "CampaignExecution"("updatedAt");
CREATE TABLE "ExecutionEvent" (
  "campaignId" TEXT NOT NULL REFERENCES "CampaignExecution"("campaignId") ON DELETE RESTRICT ON UPDATE CASCADE,
  "revision" INTEGER NOT NULL,
  "actor" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "payload" TEXT NOT NULL,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("campaignId","revision")
);
COMMIT;
