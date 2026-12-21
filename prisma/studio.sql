BEGIN;
CREATE TABLE "StudioPlan" ("id" text PRIMARY KEY, "author" text NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "snapshot" text NOT NULL);
CREATE INDEX "StudioPlan_createdAt_idx" ON "StudioPlan"("createdAt");
CREATE TABLE "StudioDecision" ("id" text PRIMARY KEY, "planId" text NOT NULL REFERENCES "StudioPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE, "reviewer" text NOT NULL, "handle" text NOT NULL, "category" text NOT NULL, "verdict" text NOT NULL, "reason" text NOT NULL, "note" text NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE UNIQUE INDEX "StudioDecision_planId_reviewer_handle_key" ON "StudioDecision"("planId","reviewer","handle");
CREATE INDEX "StudioDecision_updatedAt_idx" ON "StudioDecision"("updatedAt");
COMMIT;
