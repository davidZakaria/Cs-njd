-- AlterTable
ALTER TABLE "UnitGeneratedDocument" ADD COLUMN     "isFinal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "issuedAt" TIMESTAMP(3),
ADD COLUMN     "issuedById" TEXT,
ADD COLUMN     "finalizedFromId" TEXT;

-- CreateIndex
CREATE INDEX "UnitGeneratedDocument_finalizedFromId_idx" ON "UnitGeneratedDocument"("finalizedFromId");

-- CreateIndex
CREATE INDEX "UnitGeneratedDocument_isFinal_idx" ON "UnitGeneratedDocument"("isFinal");

-- AddForeignKey
ALTER TABLE "UnitGeneratedDocument" ADD CONSTRAINT "UnitGeneratedDocument_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitGeneratedDocument" ADD CONSTRAINT "UnitGeneratedDocument_finalizedFromId_fkey" FOREIGN KEY ("finalizedFromId") REFERENCES "UnitGeneratedDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;