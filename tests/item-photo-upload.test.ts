import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient, Role } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CONDITION_PHOTO_BYTES } from "../src/lib/validation/condition-report";
import {
  isConditionUploadUrl,
  isValidItemPhotoUrl,
} from "../src/lib/validation/item";
import { AppError } from "../src/server/errors";
import {
  readItemPhoto,
  saveItemPhoto,
} from "../src/server/services/item-photo-upload.service";

const VALID_PNG = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
);
const VALID_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

function createMockDb(
  record: { id: number; role: Role; isActive: boolean } | null,
): PrismaClient {
  return {
    user: {
      findUnique: vi.fn().mockResolvedValue(record),
    },
  } as unknown as PrismaClient;
}

describe("item-photo-upload service (#436)", () => {
  let uploadDir: string;

  beforeEach(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "gearloop-item-photos-"));
  });

  afterEach(async () => {
    await fs.rm(uploadDir, { recursive: true, force: true });
  });

  it("từ chối người chưa đăng nhập, sai vai trò và tài khoản bị khóa", async () => {
    const dbOwner = createMockDb({ id: 2, role: "OWNER", isActive: true });

    await expect(
      saveItemPhoto(null, { type: "image/png", size: VALID_PNG.length, bytes: VALID_PNG }, { db: dbOwner, uploadDir }),
    ).rejects.toMatchObject({ code: "ERR-SYS-003", status: 401 });

    const dbRenter = createMockDb({ id: 3, role: "RENTER", isActive: true });
    await expect(
      saveItemPhoto(
        { id: 3, role: "RENTER" },
        { type: "image/png", size: VALID_PNG.length, bytes: VALID_PNG },
        { db: dbRenter, uploadDir },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

    const dbAdmin = createMockDb({ id: 1, role: "ADMIN", isActive: true });
    await expect(
      saveItemPhoto(
        { id: 1, role: "ADMIN" },
        { type: "image/png", size: VALID_PNG.length, bytes: VALID_PNG },
        { db: dbAdmin, uploadDir },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

    const dbLocked = createMockDb({ id: 2, role: "OWNER", isActive: false });
    await expect(
      saveItemPhoto(
        { id: 2, role: "OWNER" },
        { type: "image/png", size: VALID_PNG.length, bytes: VALID_PNG },
        { db: dbLocked, uploadDir },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });
  });

  it("chặn ảnh quá 5MB, sai MIME, tệp rỗng và giả mạo magic bytes", async () => {
    const db = createMockDb({ id: 2, role: "OWNER", isActive: true });
    const owner = { id: 2, role: "OWNER" as const };

    await expect(
      saveItemPhoto(
        owner,
        { type: "image/png", size: 0, bytes: new Uint8Array(0) },
        { db, uploadDir },
      ),
    ).rejects.toBeInstanceOf(AppError);

    await expect(
      saveItemPhoto(
        owner,
        {
          type: "image/png",
          size: MAX_CONDITION_PHOTO_BYTES + 1,
          bytes: VALID_PNG,
        },
        { db, uploadDir },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });

    const fakeBytes = new TextEncoder().encode("not an image");
    await expect(
      saveItemPhoto(
        owner,
        { type: "image/png", size: fakeBytes.length, bytes: fakeBytes },
        { db, uploadDir },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });

    await expect(
      saveItemPhoto(
        owner,
        { type: "image/jpeg", size: VALID_PNG.length, bytes: VALID_PNG },
        { db, uploadDir },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });

    await expect(
      saveItemPhoto(
        owner,
        { type: "image/gif", size: VALID_PNG.length, bytes: VALID_PNG },
        { db, uploadDir },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });
  });

  it("lưu ảnh PNG/JPEG hợp lệ vào thư mục tách biệt khỏi kho bàn giao và đọc công khai được", async () => {
    const db = createMockDb({ id: 2, role: "OWNER", isActive: true });
    const owner = { id: 2, role: "OWNER" as const };

    const pngResult = await saveItemPhoto(
      owner,
      { type: "image/png", size: VALID_PNG.length, bytes: VALID_PNG },
      { db, uploadDir },
    );
    expect(pngResult.url).toMatch(/^\/api\/item-photos\/[0-9a-f-]+\.png$/);
    expect(isValidItemPhotoUrl(pngResult.url)).toBe(true);
    expect(isConditionUploadUrl(pngResult.url)).toBe(false);

    const readPng = await readItemPhoto(pngResult.filename, { uploadDir });
    expect(readPng.contentType).toBe("image/png");
    expect(readPng.bytes).toEqual(VALID_PNG);

    const jpgResult = await saveItemPhoto(
      owner,
      { type: "image/jpeg", size: VALID_JPEG.length, bytes: VALID_JPEG },
      { db, uploadDir },
    );
    expect(jpgResult.url).toMatch(/^\/api\/item-photos\/[0-9a-f-]+\.jpg$/);
    expect(isValidItemPhotoUrl(jpgResult.url)).toBe(true);

    const readJpg = await readItemPhoto(jpgResult.filename, { uploadDir });
    expect(readJpg.contentType).toBe("image/jpeg");
    expect(readJpg.bytes).toEqual(VALID_JPEG);
  });

  it("chặn tên tệp không hợp lệ, path traversal và tệp không tồn tại", async () => {
    await expect(
      readItemPhoto("../etc/passwd", { uploadDir }),
    ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });

    await expect(
      readItemPhoto("bad-name.png", { uploadDir }),
    ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });

    await expect(
      readItemPhoto("550e8400-e29b-41d4-a716-446655440000.png", { uploadDir }),
    ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });
  });
});
