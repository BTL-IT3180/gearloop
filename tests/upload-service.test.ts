import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Prisma, PrismaClient, ReportPhase, Role } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import {
  attachConditionPhotosToReport,
  readConditionPhoto,
  saveConditionPhoto,
} from "../src/server/services/upload.service";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "gearloop-upload-test-"));
const NOW = new Date("2030-07-10T10:00:00.000Z");
const VALID_CAPTURE = "2030-07-10T09:58:00.000Z";
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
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

function createInMemoryDb(seed: {
  users: FakeUser[];
  bookings: FakeBooking[];
}) {
  const uploads: FakeUploadRow[] = [];
  let nextId = 1;

  const db = {
    user: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        seed.users.find((u) => u.id === where.id) ?? null,
    },
    booking: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        seed.bookings.find((b) => b.id === where.id) ?? null,
    },
    conditionPhotoUpload: {
      count: async ({
        where,
      }: {
        where: {
          bookingId?: number;
          phase?: ReportPhase;
          attachedReportId?: null;
          expiresAt?: { gt: Date };
          uploaderId?: number;
          createdAt?: { gte: Date };
        };
      }) =>
        uploads.filter((row) => {
          if (where.bookingId !== undefined && row.bookingId !== where.bookingId) return false;
          if (where.phase !== undefined && row.phase !== where.phase) return false;
          if (where.attachedReportId === null && row.attachedReportId !== null) return false;
          if (where.expiresAt?.gt && !(row.expiresAt > where.expiresAt.gt)) return false;
          if (where.uploaderId !== undefined && row.uploaderId !== where.uploaderId) return false;
          if (where.createdAt?.gte && !(row.createdAt >= where.createdAt.gte)) return false;
          return true;
        }).length,

      create: async ({ data }: { data: Omit<FakeUploadRow, "id" | "attachedReportId" | "attachedAt" | "createdAt"> & { createdAt?: Date } }) => {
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
        const booking = seed.bookings.find((b) => b.id === row.bookingId);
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
    },
  };

  return {
    db: db as unknown as PrismaClient,
    tx: db as unknown as Prisma.TransactionClient,
    uploads,
  };
}

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("upload.service (E4-F3-T1 · #281)", () => {
  const baseUsers: FakeUser[] = [
    { id: 1, role: "ADMIN", isActive: true, fullName: "Admin" },
    { id: 2, role: "RENTER", isActive: false, fullName: "Locked Renter" },
    { id: 3, role: "OWNER", isActive: true, fullName: "Owner" },
    { id: 4, role: "RENTER", isActive: true, fullName: "Renter" },
    { id: 5, role: "RENTER", isActive: true, fullName: "Stranger Renter" },
    { id: 6, role: "OWNER", isActive: true, fullName: "Stranger Owner" },
  ];

  const baseBookings: FakeBooking[] = [
    { id: 10, status: "APPROVED", renterId: 4, item: { ownerId: 3 }, conditionReports: [] },
    { id: 11, status: "APPROVED", renterId: 4, item: { ownerId: 3 }, conditionReports: [] },
    { id: 12, status: "PICKED_UP", renterId: 4, item: { ownerId: 3 }, conditionReports: [{ phase: "PICKUP" }] },
  ];

  it("kiểm tra RBAC, tài khoản bị khóa và quyền sở hữu đơn thuê khi tải ảnh", async () => {
    const { db } = createInMemoryDb({ users: baseUsers, bookings: baseBookings });

    await expect(
      saveConditionPhoto(
        null,
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-SYS-003", status: 401 });

    await expect(
      saveConditionPhoto(
        { id: 1, role: "ADMIN" },
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

    await expect(
      saveConditionPhoto(
        { id: 2, role: "RENTER" },
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });

    // Người không liên quan đến đơn thuê bị chặn 403
    await expect(
      saveConditionPhoto(
        { id: 5, role: "RENTER" },
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

    // Sai giai đoạn (Owner tải cho PICKUP hoặc tải RETURN khi đơn mới APPROVED)
    await expect(
      saveConditionPhoto(
        { id: 3, role: "OWNER" },
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

    await expect(
      saveConditionPhoto(
        { id: 3, role: "OWNER" },
        { bookingId: 10, phase: "RETURN", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-017", status: 409 });
  });

  it("chấp nhận PNG đổi tên thành JPG theo chữ ký nhị phân, chặn tệp giả và chặn IDOR khi đọc ảnh", async () => {
    const { db } = createInMemoryDb({ users: baseUsers, bookings: baseBookings });

    // PNG bytes nhưng client gửi MIME image/jpeg → vẫn lưu đúng .png và image/png
    const saved = await saveConditionPhoto(
      { id: 4, role: "RENTER" },
      { bookingId: 10, phase: "PICKUP", type: "image/jpeg", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
      { db, uploadDir: tempDir, now: NOW },
    );

    expect(saved.url).toBe(`/api/uploads/condition-photos/${saved.filename}`);
    expect(saved.filename).toMatch(/\.png$/);
    expect(saved.mimeType).toBe("image/png");
    expect(saved.bookingId).toBe(10);
    expect(saved.phase).toBe("PICKUP");

    // Renter của đơn, Owner của đơn và Admin đều đọc được
    for (const allowedActor of [
      { id: 4, role: "RENTER" as const },
      { id: 3, role: "OWNER" as const },
      { id: 1, role: "ADMIN" as const },
    ]) {
      const loaded = await readConditionPhoto(allowedActor, saved.filename, {
        db,
        uploadDir: tempDir,
      });
      expect(loaded.contentType).toBe("image/png");
      expect(Array.from(loaded.bytes)).toEqual(Array.from(PNG_BYTES));
    }

    // Người ngoài (IDOR) và tài khoản bị khóa bị chặn 403
    await expect(
      readConditionPhoto({ id: 5, role: "RENTER" }, saved.filename, { db, uploadDir: tempDir }),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

    await expect(
      readConditionPhoto({ id: 6, role: "OWNER" }, saved.filename, { db, uploadDir: tempDir }),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

    await expect(
      readConditionPhoto({ id: 2, role: "RENTER" }, saved.filename, { db, uploadDir: tempDir }),
    ).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });

    // Path traversal & tệp giả chữ ký
    await expect(
      readConditionPhoto({ id: 1, role: "ADMIN" }, "../secret.png", { db, uploadDir: tempDir }),
    ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });

    await expect(
      saveConditionPhoto(
        { id: 4, role: "RENTER" },
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: 4, bytes: new Uint8Array([1, 2, 3, 4]), capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });
  });

  it("chặn vượt giới hạn số tệp chờ và giới hạn tần suất tải ảnh", async () => {
    const { db } = createInMemoryDb({ users: baseUsers, bookings: baseBookings });

    await saveConditionPhoto(
      { id: 4, role: "RENTER" },
      { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
      { db, uploadDir: tempDir, now: NOW, maxPendingPerPhase: 1, maxUploadsPerMinute: 10 },
    );

    await expect(
      saveConditionPhoto(
        { id: 4, role: "RENTER" },
        { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW, maxPendingPerPhase: 1, maxUploadsPerMinute: 10 },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });

    await expect(
      saveConditionPhoto(
        { id: 4, role: "RENTER" },
        { bookingId: 11, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db, uploadDir: tempDir, now: NOW, maxPendingPerPhase: 10, maxUploadsPerMinute: 1 },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });
  });

  it("chặn dùng lại ảnh của đơn khác/sai giai đoạn và xử lý an toàn khi 2 yêu cầu gắn đồng thời cùng 1 ảnh", async () => {
    const { db, tx, uploads } = createInMemoryDb({ users: baseUsers, bookings: baseBookings });

    const saved = await saveConditionPhoto(
      { id: 4, role: "RENTER" },
      { bookingId: 10, phase: "PICKUP", type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
      { db, uploadDir: tempDir, now: NOW },
    );

    // Không thể gắn ảnh của đơn #10 vào đơn #11 hoặc giai đoạn RETURN
    await expect(
      attachConditionPhotosToReport(tx, {
        actorId: 4,
        bookingId: 11,
        phase: "PICKUP",
        reportId: 101,
        photoUrls: [saved.url],
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "ERR-USR-013", status: 400 });

    await expect(
      attachConditionPhotosToReport(tx, {
        actorId: 4,
        bookingId: 10,
        phase: "RETURN",
        reportId: 102,
        photoUrls: [saved.url],
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "ERR-USR-013", status: 400 });

    // Hai yêu cầu cùng lúc gắn 1 ảnh đang chờ: chỉ đúng 1 yêu cầu thành công
    const results = await Promise.allSettled([
      attachConditionPhotosToReport(tx, {
        actorId: 4,
        bookingId: 10,
        phase: "PICKUP",
        reportId: 201,
        photoUrls: [saved.url],
        now: NOW,
      }),
      attachConditionPhotosToReport(tx, {
        actorId: 4,
        bookingId: 10,
        phase: "PICKUP",
        reportId: 202,
        photoUrls: [saved.url],
        now: NOW,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(uploads).toHaveLength(1);
    expect(uploads[0].attachedReportId).toBe(201);
  });
});
