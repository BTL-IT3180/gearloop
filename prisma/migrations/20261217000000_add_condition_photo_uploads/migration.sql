-- E4-F3-T1 (#281): Lưu liên kết người thao tác – đơn thuê – giai đoạn cho ảnh bàn giao riêng tư
-- và chuẩn bị chỉ mục dọn tệp bỏ dở cho E4-F3-T2 (#282).

CREATE TABLE "ConditionPhotoUpload" (
    "id" SERIAL NOT NULL,
    "filename" TEXT NOT NULL,
    "uploaderId" INTEGER NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "phase" "ReportPhase" NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL,
    "attachedReportId" INTEGER,
    "attachedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConditionPhotoUpload_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConditionPhotoUpload_size_check" CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 5242880),
    CONSTRAINT "ConditionPhotoUpload_mime_check" CHECK ("mimeType" IN ('image/jpeg', 'image/png')),
    CONSTRAINT "ConditionPhotoUpload_expiry_check" CHECK ("expiresAt" > "createdAt")
);

CREATE UNIQUE INDEX "ConditionPhotoUpload_filename_key" ON "ConditionPhotoUpload"("filename");

CREATE INDEX "ConditionPhotoUpload_bookingId_phase_attachedReportId_expires_idx"
  ON "ConditionPhotoUpload"("bookingId", "phase", "attachedReportId", "expiresAt");

CREATE INDEX "ConditionPhotoUpload_uploaderId_createdAt_idx"
  ON "ConditionPhotoUpload"("uploaderId", "createdAt");

CREATE INDEX "ConditionPhotoUpload_attachedReportId_expiresAt_idx"
  ON "ConditionPhotoUpload"("attachedReportId", "expiresAt");

ALTER TABLE "ConditionPhotoUpload"
  ADD CONSTRAINT "ConditionPhotoUpload_uploaderId_fkey"
  FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ConditionPhotoUpload"
  ADD CONSTRAINT "ConditionPhotoUpload_bookingId_fkey"
  FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ConditionPhotoUpload"
  ADD CONSTRAINT "ConditionPhotoUpload_attachedReportId_fkey"
  FOREIGN KEY ("attachedReportId") REFERENCES "ConditionReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
