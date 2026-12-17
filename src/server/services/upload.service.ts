import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Prisma, PrismaClient, ReportPhase, Role } from "@prisma/client";
import { requireOwnership, requireRole } from "../../lib/rbac";
import { parseBookingId } from "../../lib/validation/booking";
import {
  extractConditionPhotoFilename,
  MAX_CONDITION_PHOTOS,
  validateConditionPhotoFile,
} from "../../lib/validation/condition-report";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { bookingRepository } from "../repositories/booking.repository";
import {
  uploadRepository,
  type UploadDbClient,
} from "../repositories/upload.repository";
import type { ServiceActor } from "./item.service";

const CONDITION_PHOTO_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$/;

export const PENDING_CONDITION_PHOTO_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_PENDING_UPLOADS_PER_PHASE = MAX_CONDITION_PHOTOS;
export const UPLOAD_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const MAX_UPLOADS_PER_MINUTE = 20;

export type SavedConditionPhoto = {
  url: string;
  filename: string;
  bookingId: number;
  phase: ReportPhase;
  mimeType: "image/jpeg" | "image/png";
  sizeBytes: number;
  capturedAt: string;
};

function toRbacSession(actor: ServiceActor | null | undefined) {
  return actor ? { user: { id: String(actor.id), role: actor.role } } : null;
}

function parseReportPhase(raw: unknown): ReportPhase {
  if (raw === "PICKUP" || raw === "RETURN") {
    return raw;
  }
  throw new AppError(
    "ERR-USR-005",
    ["Giai đoạn biên bản hợp lệ (PICKUP hoặc RETURN)"],
    400,
  );
}

/**
 * Quy tắc dùng chung kiểm tra tài khoản còn hoạt động và đúng vai trò trong DB
 * cho các thao tác upload, gắn và đọc ảnh bàn giao.
 */
export async function assertActiveUploadActor(
  actor: ServiceActor | null | undefined,
  db: UploadDbClient,
  ...allowedRoles: Role[]
): Promise<ServiceActor> {
  requireRole(toRbacSession(actor), ...allowedRoles);
  const current = actor as ServiceActor;

  const userRecord = await bookingRepository.findUserById(current.id, db);
  if (!userRecord) {
    throw new AppError("ERR-SYS-003");
  }
  if (!userRecord.isActive) {
    throw new AppError("ERR-USR-011");
  }
  if (!allowedRoles.includes(userRecord.role)) {
    throw new AppError("ERR-USR-008");
  }

  return { id: userRecord.id, role: userRecord.role };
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
    bookingId: unknown;
    phase: unknown;
    type: string;
    size: number;
    bytes: Uint8Array;
    capturedAt: unknown;
  },
  options?: {
    db?: PrismaClient;
    now?: Date;
    uploadDir?: string;
    maxPendingPerPhase?: number;
    maxUploadsPerMinute?: number;
  },
): Promise<SavedConditionPhoto> {
  const db = options?.db ?? prisma;
  const current = await assertActiveUploadActor(actor, db, "RENTER", "OWNER");
  const session = toRbacSession(current);
  const bookingId = parseBookingId(input.bookingId);
  const phase = parseReportPhase(input.phase);
  const now = options?.now ?? new Date();

  const booking = await uploadRepository.findBookingForPhotoUpload(db, bookingId);
  if (!booking) {
    throw new AppError("ERR-USR-004");
  }

  if (phase === "PICKUP") {
    if (current.role !== "RENTER") {
      throw new AppError("ERR-USR-008");
    }
    requireOwnership({ ownerId: booking.renterId }, session);
    const hasPickup = booking.conditionReports.some((r) => r.phase === "PICKUP");
    if (booking.status !== "APPROVED" || hasPickup) {
      throw new AppError("ERR-USR-016");
    }
  } else {
    if (current.role !== "OWNER") {
      throw new AppError("ERR-USR-008");
    }
    requireOwnership({ ownerId: booking.item.ownerId }, session);
    const hasReturn = booking.conditionReports.some((r) => r.phase === "RETURN");
    if (booking.status !== "PICKED_UP" || hasReturn) {
      throw new AppError("ERR-USR-017");
    }
  }

  const maxPerMinute = options?.maxUploadsPerMinute ?? MAX_UPLOADS_PER_MINUTE;
  const maxPending = options?.maxPendingPerPhase ?? MAX_PENDING_UPLOADS_PER_PHASE;
  const rateWindowStart = new Date(now.getTime() - UPLOAD_RATE_LIMIT_WINDOW_MS);

  const [recentCount, pendingCount] = await Promise.all([
    uploadRepository.countRecentUploadsByUser(db, {
      uploaderId: current.id,
      since: rateWindowStart,
    }),
    uploadRepository.countPendingUploadsForBookingPhase(db, {
      bookingId: booking.id,
      phase,
      now,
    }),
  ]);

  if (recentCount >= maxPerMinute) {
    throw new AppError(
      "ERR-USR-005",
      [`Vượt giới hạn tải ảnh (${maxPerMinute} tệp/phút), vui lòng thử lại sau`],
      400,
    );
  }
  if (pendingCount >= maxPending) {
    throw new AppError(
      "ERR-USR-005",
      [`Vượt giới hạn tối đa ${maxPending} ảnh đang chờ cho giai đoạn ${phase}`],
      400,
    );
  }

  const validated = validateConditionPhotoFile({
    size: input.size,
    type: input.type,
    bytes: input.bytes,
    capturedAt: input.capturedAt,
    now,
  });

  const uploadDir = resolveConditionPhotoUploadDir(options?.uploadDir);
  await fs.mkdir(uploadDir, { recursive: true });

  const filename = `${randomUUID()}.${validated.format}`;
  const targetPath = path.join(uploadDir, filename);
  await fs.writeFile(targetPath, input.bytes);

  const expiresAt = new Date(now.getTime() + PENDING_CONDITION_PHOTO_TTL_MS);

  try {
    await uploadRepository.createConditionPhotoUpload(db, {
      filename,
      uploaderId: current.id,
      bookingId: booking.id,
      phase,
      mimeType: validated.mimeType,
      sizeBytes: input.bytes.length,
      capturedAt: new Date(validated.capturedAt),
      expiresAt,
      createdAt: now,
    });
  } catch (error) {
    await fs.unlink(targetPath).catch(() => undefined);
    throw error;
  }

  return {
    url: `/api/uploads/condition-photos/${filename}`,
    filename,
    bookingId: booking.id,
    phase,
    mimeType: validated.mimeType,
    sizeBytes: input.bytes.length,
    capturedAt: validated.capturedAt,
  };
}

/**
 * Gắn nguyên tử các ảnh đã tải lên vào ConditionReport trong cùng transaction DB.
 * Chặn dùng lại ảnh của đơn khác, sai giai đoạn, sai người tải hoặc gắn trùng đồng thời.
 */
export async function attachConditionPhotosToReport(
  tx: Prisma.TransactionClient,
  params: {
    actorId: number;
    bookingId: number;
    phase: ReportPhase;
    reportId: number;
    photoUrls: readonly (string | null)[];
    now: Date;
  },
): Promise<void> {
  const uniqueFilenames = Array.from(
    new Set(
      params.photoUrls
        .map((url) => (url ? extractConditionPhotoFilename(url) : null))
        .filter((name): name is string => name !== null),
    ),
  );

  if (uniqueFilenames.length === 0) {
    return;
  }

  const attachedCount = await uploadRepository.attachConditionPhotos(tx, {
    filenames: uniqueFilenames,
    bookingId: params.bookingId,
    phase: params.phase,
    uploaderId: params.actorId,
    reportId: params.reportId,
    now: params.now,
  });

  if (attachedCount !== uniqueFilenames.length) {
    throw new AppError("ERR-USR-013");
  }
}

export async function readConditionPhoto(
  actor: ServiceActor | null | undefined,
  filename: string,
  options?: { db?: PrismaClient; uploadDir?: string },
): Promise<{ bytes: Uint8Array; contentType: "image/jpeg" | "image/png" }> {
  const db = options?.db ?? prisma;
  const current = await assertActiveUploadActor(
    actor,
    db,
    "ADMIN",
    "OWNER",
    "RENTER",
  );
  const session = toRbacSession(current);

  const match = CONDITION_PHOTO_FILENAME_REGEX.exec(filename);
  if (!match) {
    throw new AppError("ERR-USR-004");
  }

  const record = await uploadRepository.findConditionPhotoByFilename(
    db,
    filename,
  );
  if (!record) {
    throw new AppError("ERR-USR-004");
  }

  if (current.role === "RENTER") {
    requireOwnership({ ownerId: record.booking.renterId }, session);
  } else if (current.role === "OWNER") {
    requireOwnership({ ownerId: record.booking.item.ownerId }, session);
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
    const contentType =
      record.mimeType === "image/jpeg" ? "image/jpeg" : "image/png";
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

export type CleanupConditionPhotosResult = {
  scannedCount: number;
  deletedCount: number;
  skippedCount: number;
  deletedFilenames: string[];
  /** Ảnh đã xóa bản ghi nhưng không xóa được tệp (tệp mồ côi cần xử lý tay). */
  failed: CleanupConditionPhotoFailure[];
};

export type CleanupConditionPhotoFailure = {
  id: number;
  filename: string;
  code: string;
};

const DEFAULT_CLEANUP_BATCH_SIZE = 100;

/**
 * E4-F3-T2 (#282): Dọn các ảnh bàn giao đang chờ đã quá hạn mà chưa gắn vào biên bản.
 * Kiểm tra lại điều kiện `attachedReportId IS NULL AND expiresAt <= now` trong transaction
 * trước khi xóa bản ghi và tệp vật lý, tránh race condition với luồng gắn ảnh đồng thời.
 */
export async function cleanupExpiredConditionPhotoUploads(options?: {
  db?: PrismaClient;
  now?: Date;
  uploadDir?: string;
  batchSize?: number;
}): Promise<CleanupConditionPhotosResult> {
  const db = options?.db ?? prisma;
  const now = options?.now ?? new Date();
  const batchSize = options?.batchSize ?? DEFAULT_CLEANUP_BATCH_SIZE;
  const uploadDir = resolveConditionPhotoUploadDir(options?.uploadDir);
  const rootWithSep = uploadDir.endsWith(path.sep)
    ? uploadDir
    : `${uploadDir}${path.sep}`;

  const candidates = await uploadRepository.findExpiredPendingUploads(db, {
    now,
    limit: batchSize,
  });

  let deletedCount = 0;
  let skippedCount = 0;
  const deletedFilenames: string[] = [];
  const failed: CleanupConditionPhotoFailure[] = [];

  for (const candidate of candidates) {
    const deleted = await db.$transaction(async (tx) =>
      uploadRepository.deleteExpiredPendingUploadInTx(tx, {
        id: candidate.id,
        now,
      }),
    );

    if (deleted !== 1) {
      skippedCount += 1;
      continue;
    }

    // Bản ghi DB đã xóa (commit) nên không rollback được: lỗi xóa tệp chỉ ghi nhận và log theo
    // từng ảnh để truy vết tệp mồ côi, rồi tiếp tục dọn các ảnh còn lại trong lô.
    const unlinkError = await removeUploadFile(uploadDir, rootWithSep, candidate.filename);
    if (unlinkError) {
      failed.push({ id: candidate.id, filename: candidate.filename, code: unlinkError });
      console.error(
        JSON.stringify({
          action: "uploads.cleanup.unlink_failed",
          uploadId: candidate.id,
          filename: candidate.filename,
          code: unlinkError,
        }),
      );
      continue;
    }

    deletedCount += 1;
    deletedFilenames.push(candidate.filename);
  }

  return {
    scannedCount: candidates.length,
    deletedCount,
    skippedCount,
    deletedFilenames,
    failed,
  };
}

/** Xóa tệp ảnh; trả về mã lỗi nếu thất bại, `null` nếu đã xóa hoặc tệp vốn không còn (ENOENT). */
async function removeUploadFile(
  uploadDir: string,
  rootWithSep: string,
  filename: string,
): Promise<string | null> {
  const targetPath = path.resolve(uploadDir, filename);
  if (!targetPath.startsWith(rootWithSep)) {
    return "OUTSIDE_UPLOAD_DIR";
  }
  try {
    await fs.unlink(targetPath);
    return null;
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error && typeof error.code === "string"
        ? error.code
        : "UNKNOWN";
    return code === "ENOENT" ? null : code;
  }
}
