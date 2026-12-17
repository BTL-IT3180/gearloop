import { existsSync, mkdirSync, mkdtempSync, rmSync, unlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Prisma, PrismaClient, ReportPhase, Role } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  attachConditionPhotosToReport,
  cleanupExpiredConditionPhotoUploads,
  PENDING_CONDITION_PHOTO_TTL_MS,
  readConditionPhoto,
  resolveConditionPhotoUploadDir,
  saveConditionPhoto,
} from "../src/server/services/upload.service";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "gearloop-cleanup-test-"));
const NOW = new Date("2030-07-10T10:00:00.000Z");
const VALID_CAPTURE = "2030-07-10T09:58:00.000Z";
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

type FakeUser = { id: number; role: Role; isActive: boolean; fullName: string };
type FakeBooking = {
  id: number;
  status: "APPROVED" | "PICKED_UP" | "RETURNED";
  renterId: number;
  item: { ownerId: number };
  conditionReports: { phase: ReportPhase }[];
};
type FakeUploadRow = {
  id: number;
  filename: string;
  uploaderId: number;
  bookingId: number;
  phase: ReportPhase;
  mimeType: string;
  sizeBytes: number;
  capturedAt: Date;
  attachedReportId: number | null;
  attachedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
};

function createCleanupMockDb(options?: {
  onBeforeDeleteTx?: (id: number) => void;
}) {
  const users: FakeUser[] = [
    { id: 1, role: "ADMIN", isActive: true, fullName: "Admin" },
    { id: 3, role: "OWNER", isActive: true, fullName: "Owner" },
    { id: 4, role: "RENTER", isActive: true, fullName: "Renter" },
    { id: 5, role: "RENTER", isActive: true, fullName: "Stranger" },
  ];
  const bookings: FakeBooking[] = [
    { id: 10, status: "APPROVED", renterId: 4, item: { ownerId: 3 }, conditionReports: [] },
  ];
  const uploads: FakeUploadRow[] = [];
  let nextId = 1;

  const client = {
    user: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        users.find((u) => u.id === where.id) ?? null,
    },
    booking: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        bookings.find((b) => b.id === where.id) ?? null,
    },
    conditionPhotoUpload: {
      count: async () => 0,
      create: async ({
        data,
      }: {
        data: Omit<FakeUploadRow, "id" | "attachedReportId" | "attachedAt" | "createdAt"> & {
          createdAt?: Date;
        };
      }) => {
        const row: FakeUploadRow = {
          id: nextId++,
          filename: data.filename,
          uploaderId: data.uploaderId,
          bookingId: data.bookingId,
          phase: data.phase,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          capturedAt: data.capturedAt,
          attachedReportId: null,
          attachedAt: null,
          expiresAt: data.expiresAt,
          createdAt: data.createdAt ?? NOW,
        };
        uploads.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { filename: string } }) => {
        const row = uploads.find((u) => u.filename === where.filename);
        if (!row) return null;
        const booking = bookings.find((b) => b.id === row.bookingId);
        if (!booking) return null;
        return {
          ...row,
          booking: {
            id: booking.id,
            renterId: booking.renterId,
            item: { ownerId: booking.item.ownerId },
          },
        };
      },
      findMany: async ({
        where,
      }: {
        where: { attachedReportId: null; expiresAt: { lte: Date } };
      }) =>
        uploads
          .filter(
            (row) =>
              row.attachedReportId === null && row.expiresAt <= where.expiresAt.lte,
          )
          .map((row) => ({ id: row.id, filename: row.filename })),
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          filename: { in: string[] };
          bookingId: number;
          phase: ReportPhase;
          uploaderId: number;
          attachedReportId: null;
          expiresAt: { gt: Date };
        };
        data: { attachedReportId: number; attachedAt: Date };
      }) => {
        let count = 0;
        for (const row of uploads) {
          if (
            where.filename.in.includes(row.filename) &&
            row.bookingId === where.bookingId &&
            row.phase === where.phase &&
            row.uploaderId === where.uploaderId &&
            row.attachedReportId === null &&
            row.expiresAt > where.expiresAt.gt
          ) {
            row.attachedReportId = data.attachedReportId;
            row.attachedAt = data.attachedAt;
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({
        where,
      }: {
        where: { id: number; attachedReportId: null; expiresAt: { lte: Date } };
      }) => {
        options?.onBeforeDeleteTx?.(where.id);
        const idx = uploads.findIndex(
          (row) =>
            row.id === where.id &&
            row.attachedReportId === null &&
            row.expiresAt <= where.expiresAt.lte,
        );
        if (idx === -1) {
          return { count: 0 };
        }
        uploads.splice(idx, 1);
        return { count: 1 };
      },
    },
    $transaction: async <T,>(fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
      fn(client as unknown as Prisma.TransactionClient),
  };

  return {
    db: client as unknown as PrismaClient,
    tx: client as unknown as Prisma.TransactionClient,
    uploads,
  };
}

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("upload cleanup & persistent storage (E4-F3-T2 · #282)", () => {
  it("dọn tệp quá hạn chưa gắn nhưng giữ nguyên ảnh đã gắn vào biên bản và ảnh chưa hết hạn", async () => {
    const { db, tx, uploads } = createCleanupMockDb();

    const expiredOrphan = await saveConditionPhoto(
      { id: 4, role: "RENTER" },
      { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
      { db, uploadDir: tempDir, now: NOW },
    );

    const attachedPhoto = await saveConditionPhoto(
      { id: 4, role: "RENTER" },
      { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
      { db, uploadDir: tempDir, now: NOW },
    );

    const pendingNotExpired = await saveConditionPhoto(
      { id: 4, role: "RENTER" },
      { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
      { db, uploadDir: tempDir, now: NOW },
    );

    await attachConditionPhotosToReport(tx, {
      actorId: 4,
      bookingId: 10,
      phase: "PICKUP",
      reportId: 501,
      photoUrls: [attachedPhoto.url],
      now: NOW,
    });

    const afterExpiry = new Date(NOW.getTime() + PENDING_CONDITION_PHOTO_TTL_MS + 1000);
    // Ảnh chờ thứ ba được tải lên muộn hơn nên còn hạn tại thời điểm dọn.
    const pendingRow = uploads.find((row) => row.filename === pendingNotExpired.filename);
    if (!pendingRow) throw new Error("pending upload row missing");
    pendingRow.expiresAt = new Date(afterExpiry.getTime() + 60 * 60 * 1000);

    const cleanupResult = await cleanupExpiredConditionPhotoUploads({
      db,
      uploadDir: tempDir,
      now: afterExpiry,
    });

    expect(cleanupResult.scannedCount).toBe(1);
    expect(cleanupResult.deletedCount).toBe(1);
    expect(cleanupResult.skippedCount).toBe(0);
    expect(cleanupResult.failed).toEqual([]);
    expect(cleanupResult.deletedFilenames).toEqual([expiredOrphan.filename]);
    expect(existsSync(path.join(tempDir, expiredOrphan.filename))).toBe(false);
    expect(existsSync(path.join(tempDir, attachedPhoto.filename))).toBe(true);
    expect(existsSync(path.join(tempDir, pendingNotExpired.filename))).toBe(true);
    expect(uploads.map((row) => row.filename).sort()).toEqual(
      [attachedPhoto.filename, pendingNotExpired.filename].sort(),
    );

    // Ảnh đã gắn vẫn đọc được từng byte sau khi dọn
    const loaded = await readConditionPhoto({ id: 4, role: "RENTER" }, attachedPhoto.filename, {
      db,
      uploadDir: tempDir,
    });
    expect(Buffer.compare(Buffer.from(loaded.bytes), Buffer.from(PNG_BYTES))).toBe(0);

    // Gắn ảnh đã bị dọn phải thất bại, không để lại liên kết hỏng
    await expect(
      attachConditionPhotosToReport(tx, {
        actorId: 4,
        bookingId: 10,
        phase: "PICKUP",
        reportId: 502,
        photoUrls: [expiredOrphan.url],
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "ERR-USR-013", status: 400 });
  });

  it("bỏ qua an toàn khi ảnh vừa được gắn đồng thời trước lúc transaction dọn chạy", async () => {
    let attachedRowId = 0;
    const { db, uploads } = createCleanupMockDb({
      onBeforeDeleteTx: (id) => {
        if (id === attachedRowId) {
          const row = uploads.find((u) => u.id === id);
          if (row) {
            row.attachedReportId = 777;
            row.attachedAt = NOW;
          }
        }
      },
    });

    const saved = await saveConditionPhoto(
      { id: 4, role: "RENTER" },
      { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
      { db, uploadDir: tempDir, now: NOW },
    );
    attachedRowId = uploads[0].id;

    const afterExpiry = new Date(NOW.getTime() + PENDING_CONDITION_PHOTO_TTL_MS + 1000);
    const result = await cleanupExpiredConditionPhotoUploads({
      db,
      uploadDir: tempDir,
      now: afterExpiry,
    });

    expect(result.scannedCount).toBe(1);
    expect(result.deletedCount).toBe(0);
    expect(result.skippedCount).toBe(1);
    expect(existsSync(path.join(tempDir, saved.filename))).toBe(true);
    expect(uploads[0].attachedReportId).toBe(777);
  });

  it("xóa tệp lỗi (khác ENOENT) không dừng cả lô: log uploadId/filename, không tính là đã xóa, vẫn dọn ảnh còn lại", async () => {
    const { db, uploads } = createCleanupMockDb();
    const upload = () =>
      saveConditionPhoto(
        { id: 4, role: "RENTER" },
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW },
      );
    const stuck = await upload();
    const removable = await upload();
    const stuckId = uploads.find((row) => row.filename === stuck.filename)?.id;

    // Thay tệp bằng thư mục cùng tên: unlink báo EISDIR/EPERM tùy hệ điều hành, không phải ENOENT.
    const stuckPath = path.join(tempDir, stuck.filename);
    unlinkSync(stuckPath);
    mkdirSync(stuckPath);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      const result = await cleanupExpiredConditionPhotoUploads({
        db,
        uploadDir: tempDir,
        now: new Date(NOW.getTime() + PENDING_CONDITION_PHOTO_TTL_MS + 1000),
      });

      expect(result.scannedCount).toBe(2);
      expect(result.deletedCount).toBe(1);
      expect(result.deletedFilenames).toEqual([removable.filename]);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0]).toMatchObject({ id: stuckId, filename: stuck.filename });
      expect(result.failed[0].code).not.toBe("ENOENT");
      expect(existsSync(path.join(tempDir, removable.filename))).toBe(false);
      expect(uploads).toHaveLength(0);

      expect(errorLog).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(errorLog.mock.calls[0][0]))).toMatchObject({
        action: "uploads.cleanup.unlink_failed",
        uploadId: stuckId,
        filename: stuck.filename,
      });
    } finally {
      errorLog.mockRestore();
      rmSync(stuckPath, { recursive: true, force: true });
    }
  });

  it("lưu vào vùng GEARLOOP_UPLOAD_DIR tách khỏi cây ứng dụng, so khớp từng byte và giữ chặn quyền đọc", async () => {
    const volumeDir = mkdtempSync(path.join(os.tmpdir(), "gearloop-volume-"));
    const prevEnv = process.env.GEARLOOP_UPLOAD_DIR;
    process.env.GEARLOOP_UPLOAD_DIR = volumeDir;

    try {
      expect(resolveConditionPhotoUploadDir()).toBe(path.resolve(volumeDir));
      const { db } = createCleanupMockDb();

      const saved = await saveConditionPhoto(
        { id: 4, role: "RENTER" },
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, now: NOW },
      );

      // Đọc lại từ vùng lưu trữ bền vững (mô phỏng sau khi tạo lại container)
      const reloaded = await readConditionPhoto({ id: 3, role: "OWNER" }, saved.filename, {
        db,
      });
      expect(Buffer.compare(Buffer.from(reloaded.bytes), Buffer.from(PNG_BYTES))).toBe(0);

      // Người ngoài vẫn bị từ chối 403
      await expect(
        readConditionPhoto({ id: 5, role: "RENTER" }, saved.filename, { db }),
      ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    } finally {
      if (prevEnv === undefined) {
        delete process.env.GEARLOOP_UPLOAD_DIR;
      } else {
        process.env.GEARLOOP_UPLOAD_DIR = prevEnv;
      }
      rmSync(volumeDir, { recursive: true, force: true });
    }
  });
});
