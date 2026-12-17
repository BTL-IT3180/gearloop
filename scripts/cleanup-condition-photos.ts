import { prisma } from "../src/server/db/client";
import { cleanupExpiredConditionPhotoUploads } from "../src/server/services/upload.service";

async function main() {
  const result = await cleanupExpiredConditionPhotoUploads();
  console.log(
    JSON.stringify({
      action: "uploads.cleanup",
      scannedCount: result.scannedCount,
      deletedCount: result.deletedCount,
      skippedCount: result.skippedCount,
      failedCount: result.failed.length,
    }),
  );
  if (result.failed.length > 0) {
    // Từng tệp lỗi đã được log kèm uploadId/filename; báo lỗi cho cron để có người xử lý.
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error("[uploads:cleanup] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
