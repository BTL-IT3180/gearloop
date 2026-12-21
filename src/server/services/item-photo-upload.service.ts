import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import {
  detectConditionPhotoFormat,
  MAX_CONDITION_PHOTO_BYTES,
} from "../../lib/validation/condition-report";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { type ServiceActor } from "../utils/actor";
import { assertActiveActor } from "./active-account.service";

const ITEM_PHOTO_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$/;

const FORMAT_TO_MIME = {
  jpg: "image/jpeg",
  png: "image/png",
} as const;

export type SavedItemPhoto = {
  url: string;
  filename: string;
  mimeType: "image/jpeg" | "image/png";
  sizeBytes: number;
};

export function resolveItemPhotoUploadDir(overrideDir?: string): string {
  if (overrideDir?.trim()) {
    return path.resolve(overrideDir.trim());
  }
  const configured = process.env.GEARLOOP_ITEM_PHOTO_UPLOAD_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.join(process.cwd(), ".uploads", "item-photos");
}

/**
 * Lưu ảnh công khai của tin đăng tách biệt hoàn toàn khỏi kho ảnh bằng chứng bàn giao (Q7).
 */
export async function saveItemPhoto(
  actor: ServiceActor | null | undefined,
  input: {
    type: string;
    size: number;
    bytes: Uint8Array;
  },
  options?: {
    db?: PrismaClient;
    uploadDir?: string;
  },
): Promise<SavedItemPhoto> {
  const db = options?.db ?? prisma;
  await assertActiveActor(actor, db, "OWNER");

  if (input.size <= 0 || input.bytes.byteLength <= 0) {
    throw new AppError("ERR-USR-005", ["Ảnh thực tế định dạng JPG hoặc PNG"], 400);
  }
  if (
    input.size > MAX_CONDITION_PHOTO_BYTES ||
    input.bytes.byteLength > MAX_CONDITION_PHOTO_BYTES
  ) {
    throw new AppError("ERR-USR-005", ["Ảnh dung lượng ≤ 5MB"], 400);
  }

  const format = detectConditionPhotoFormat(input.bytes);
  if (!format) {
    throw new AppError("ERR-USR-005", ["Ảnh thực tế định dạng JPG hoặc PNG"], 400);
  }
  const expectedMime = FORMAT_TO_MIME[format];
  if (input.type !== expectedMime) {
    throw new AppError("ERR-USR-005", ["Ảnh thực tế định dạng JPG hoặc PNG"], 400);
  }

  const uploadDir = resolveItemPhotoUploadDir(options?.uploadDir);
  await fs.mkdir(uploadDir, { recursive: true });

  const filename = `${randomUUID()}.${format}`;
  const targetPath = path.join(uploadDir, filename);
  await fs.writeFile(targetPath, input.bytes);

  return {
    url: `/api/item-photos/${filename}`,
    filename,
    mimeType: expectedMime,
    sizeBytes: input.bytes.byteLength,
  };
}

/**
 * Đọc ảnh công khai của tin đăng theo tên tệp UUID an toàn (chống path traversal).
 */
export async function readItemPhoto(
  filename: string,
  options?: { uploadDir?: string },
): Promise<{ bytes: Uint8Array; contentType: "image/jpeg" | "image/png" }> {
  const match = ITEM_PHOTO_FILENAME_REGEX.exec(filename);
  if (!match) {
    throw new AppError("ERR-USR-004");
  }

  const uploadDir = resolveItemPhotoUploadDir(options?.uploadDir);
  const targetPath = path.resolve(uploadDir, filename);
  const rootWithSep = uploadDir.endsWith(path.sep)
    ? uploadDir
    : `${uploadDir}${path.sep}`;
  if (!targetPath.startsWith(rootWithSep)) {
    throw new AppError("ERR-USR-004");
  }

  try {
    const buffer = await fs.readFile(targetPath);
    const contentType = match[1] === "jpg" ? "image/jpeg" : "image/png";
    return { bytes: new Uint8Array(buffer), contentType };
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      throw new AppError("ERR-USR-004");
    }
    throw error;
  }
}
