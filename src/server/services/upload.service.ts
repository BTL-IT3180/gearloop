import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { requireRole } from "../../lib/rbac";
import { validateConditionPhotoFile } from "../../lib/validation/condition-report";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { bookingRepository } from "../repositories/booking.repository";
import type { ServiceActor } from "./item.service";

const CONDITION_PHOTO_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$/;

export type SavedConditionPhoto = {
  url: string;
  filename: string;
  mimeType: "image/jpeg" | "image/png";
  sizeBytes: number;
  capturedAt: string;
};

function toRbacSession(actor: ServiceActor | null | undefined) {
  return actor ? { user: { id: String(actor.id), role: actor.role } } : null;
}

export function resolveConditionPhotoUploadDir(overrideDir?: string): string {
  if (overrideDir?.trim()) {
    return path.resolve(overrideDir.trim());
  }
  const configured = process.env.GEARLOOP_UPLOAD_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.join(process.cwd(), ".uploads", "condition-photos");
}

export async function saveConditionPhoto(
  actor: ServiceActor | null | undefined,
  input: {
    type: string;
    size: number;
    bytes: Uint8Array;
    capturedAt: unknown;
  },
  options?: { db?: PrismaClient; now?: Date; uploadDir?: string },
): Promise<SavedConditionPhoto> {
  requireRole(toRbacSession(actor), "RENTER", "OWNER");
  const current = actor as ServiceActor;
  const db = options?.db ?? prisma;

  const userRecord = await bookingRepository.findUserById(current.id, db);
  if (!userRecord) {
    throw new AppError("ERR-SYS-003");
  }
  if (!userRecord.isActive) {
    throw new AppError("ERR-USR-011");
  }
  if (userRecord.role !== "RENTER" && userRecord.role !== "OWNER") {
    throw new AppError("ERR-USR-008");
  }

  const validated = validateConditionPhotoFile({
    size: input.size,
    type: input.type,
    bytes: input.bytes,
    capturedAt: input.capturedAt,
    now: options?.now,
  });

  const uploadDir = resolveConditionPhotoUploadDir(options?.uploadDir);
  await fs.mkdir(uploadDir, { recursive: true });

  const filename = `${randomUUID()}.${validated.format}`;
  const targetPath = path.join(uploadDir, filename);
  await fs.writeFile(targetPath, input.bytes);

  return {
    url: `/api/uploads/condition-photos/${filename}`,
    filename,
    mimeType: validated.mimeType,
    sizeBytes: input.bytes.length,
    capturedAt: validated.capturedAt,
  };
}

export async function readConditionPhoto(
  actor: ServiceActor | null | undefined,
  filename: string,
  options?: { uploadDir?: string },
): Promise<{ bytes: Uint8Array; contentType: "image/jpeg" | "image/png" }> {
  requireRole(toRbacSession(actor), "ADMIN", "OWNER", "RENTER");

  const match = CONDITION_PHOTO_FILENAME_REGEX.exec(filename);
  if (!match) {
    throw new AppError("ERR-USR-004");
  }

  const uploadDir = resolveConditionPhotoUploadDir(options?.uploadDir);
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
