-- Sprint 3 security fix: tie each saved session to the browser identity that created it.
ALTER TABLE "InterviewSession" ADD COLUMN "ownerId" TEXT;

CREATE INDEX "InterviewSession_ownerId_startedAt_idx" ON "InterviewSession"("ownerId", "startedAt");
