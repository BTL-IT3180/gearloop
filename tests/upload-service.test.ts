import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient, Role } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import {
  readConditionPhoto,
  saveConditionPhoto,
} from "../src/server/services/upload.service";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "gearloop-upload-test-"));
const NOW = new Date("2030-07-10T10:00:00.000Z");
const VALID_CAPTURE = "2030-07-10T09:58:00.000Z";
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

function fakeDb(user: { id: number; role: Role; isActive: boolean; fullName: string } | null) {
  return {
    user: {
      findUnique: async () => user,
    },
  } as unknown as PrismaClient;
}

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("upload.service (E3-F1-T1)", () => {
  it("kiểm tra RBAC và tài khoản bị khóa khi tải ảnh", async () => {
    await expect(
      saveConditionPhoto(
        null,
        { type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-SYS-003", status: 401 });

    await expect(
      saveConditionPhoto(
        { id: 1, role: "ADMIN" },
        { type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db: fakeDb({ id: 1, role: "ADMIN", isActive: true, fullName: "Admin" }), uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

    await expect(
      saveConditionPhoto(
        { id: 2, role: "RENTER" },
        { type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
        { db: fakeDb({ id: 2, role: "RENTER", isActive: false, fullName: "Locked" }), uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });
  });

  it("lưu và đọc lại ảnh PNG hợp lệ, chặn path traversal và ảnh lỗi định dạng", async () => {
    const saved = await saveConditionPhoto(
      { id: 4, role: "RENTER" },
      { type: "image/png", size: PNG_BYTES.length, bytes: PNG_BYTES, capturedAt: VALID_CAPTURE },
      { db: fakeDb({ id: 4, role: "RENTER", isActive: true, fullName: "Renter" }), uploadDir: tempDir, now: NOW },
    );

    expect(saved.url).toBe(`/api/uploads/condition-photos/${saved.filename}`);
    expect(saved.filename).toMatch(/\.png$/);
    expect(saved.capturedAt).toBe(VALID_CAPTURE);

    const loaded = await readConditionPhoto({ id: 1, role: "ADMIN" }, saved.filename, {
      uploadDir: tempDir,
    });
    expect(loaded.contentType).toBe("image/png");
    expect(Array.from(loaded.bytes)).toEqual(Array.from(PNG_BYTES));

    await expect(
      readConditionPhoto(null, saved.filename, { uploadDir: tempDir }),
    ).rejects.toMatchObject({ code: "ERR-SYS-003", status: 401 });

    await expect(
      readConditionPhoto({ id: 1, role: "ADMIN" }, "../secret.png", { uploadDir: tempDir }),
    ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });

    await expect(
      saveConditionPhoto(
        { id: 4, role: "RENTER" },
        { type: "image/png", size: 4, bytes: new Uint8Array([1, 2, 3, 4]), capturedAt: VALID_CAPTURE },
        { db: fakeDb({ id: 4, role: "RENTER", isActive: true, fullName: "Renter" }), uploadDir: tempDir, now: NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });
  });
});
