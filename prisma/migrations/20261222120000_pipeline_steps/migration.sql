-- AlterTable
ALTER TABLE "Analysis" ADD COLUMN "pipelineCursor" TEXT;

-- CreateTable
CREATE TABLE "AnalysisEvent" (
    "id" TEXT NOT NULL,
    "analysisId" TEXT NOT NULL,
    "seq" BIGSERIAL NOT NULL,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalysisEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AnalysisEvent_seq_key" ON "AnalysisEvent"("seq");

-- CreateIndex
CREATE INDEX "AnalysisEvent_analysisId_seq_idx" ON "AnalysisEvent"("analysisId", "seq");

-- AddForeignKey
ALTER TABLE "AnalysisEvent" ADD CONSTRAINT "AnalysisEvent_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "Analysis"("id") ON DELETE CASCADE ON UPDATE CASCADE;
