-- AlterTable
ALTER TABLE "SecurityReport" ADD COLUMN "reviewNotes" TEXT;
ALTER TABLE "SecurityReport" ADD COLUMN "reviewedAt" DATETIME;
ALTER TABLE "SecurityReport" ADD COLUMN "reviewedGrade" TEXT;
ALTER TABLE "SecurityReport" ADD COLUMN "reviewedScore" INTEGER;
