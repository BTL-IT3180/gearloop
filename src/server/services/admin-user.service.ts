import {
  Prisma,
  type BookingStatus,
  type PrismaClient,
  type Role,
} from "@prisma/client";
import { requireRole } from "../../lib/rbac";
import {
  parseAdminModerationReason,
  parseAdminUserId,
} from "../../lib/validation/admin-user";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import {
  adminUserRepository,
  type AdminUserListRecord,
} from "../repositories/admin-user.repository";
import { isConcurrencyConflict } from "./booking.service";
import { emitNotification } from "./notification.service";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type AdminActor = {
  id: number;
  role: Role;
};

export type AdminActiveBookingSummary = {
  id: number;
  itemId: number;
  itemTitle: string;
  startDate: string;
  endDate: string;
  status: BookingStatus;
  userRoleInBooking: "RENTER" | "OWNER";
};

export type AdminUserModerationAudit = {
  action: "user.lock" | "user.unlock";
  reason: string | null;
  actorId: number | null;
  actorName: string | null;
  createdAt: string;
};

export type AdminUserView = {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  status: "ACTIVE" | "LOCKED";
  createdAt: string;
  activeBookings: AdminActiveBookingSummary[];
  lastModeration: AdminUserModerationAudit | null;
};

type AuditRecord = Awaited<
  ReturnType<typeof adminUserRepository.listLatestUserModerationAudits>
>[number];

function toRbacSession(actor: AdminActor | null | undefined) {
  return actor ? { user: { id: String(actor.id), role: actor.role } } : null;
}

function extractAuditReason(detail: Prisma.JsonValue | null): string | null {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
    return null;
  }
  const candidate = (detail as Record<string, unknown>).reason;
  return typeof candidate === "string" && candidate.trim() ? candidate : null;
}

function mapLatestAuditsByUserId(
  audits: readonly AuditRecord[],
): Map<number, AdminUserModerationAudit> {
  const byUserId = new Map<number, AdminUserModerationAudit>();
  for (const audit of audits) {
    if (!audit.entityId) continue;
    const userId = Number(audit.entityId);
    if (!Number.isSafeInteger(userId) || byUserId.has(userId)) continue;
    if (audit.action !== "user.lock" && audit.action !== "user.unlock") {
      continue;
    }
    byUserId.set(userId, {
      action: audit.action,
      reason: extractAuditReason(audit.detail),
      actorId: audit.actorId,
      actorName: audit.actor?.fullName ?? null,
      createdAt: audit.createdAt.toISOString(),
    });
  }
  return byUserId;
}

function formatAdminUserView(
  record: AdminUserListRecord,
  lastModeration: AdminUserModerationAudit | null,
): AdminUserView {
  const bookingMap = new Map<number, AdminActiveBookingSummary>();

  for (const booking of record.bookings) {
    bookingMap.set(booking.id, {
      id: booking.id,
      itemId: booking.item.id,
      itemTitle: booking.item.title,
      startDate: booking.startDate.toISOString().slice(0, 10),
      endDate: booking.endDate.toISOString().slice(0, 10),
      status: booking.status,
      userRoleInBooking: "RENTER",
    });
  }

  for (const item of record.items) {
    for (const booking of item.bookings) {
      if (!bookingMap.has(booking.id)) {
        bookingMap.set(booking.id, {
          id: booking.id,
          itemId: item.id,
          itemTitle: item.title,
          startDate: booking.startDate.toISOString().slice(0, 10),
          endDate: booking.endDate.toISOString().slice(0, 10),
          status: booking.status,
          userRoleInBooking: "OWNER",
        });
      }
    }
  }

  const activeBookings = Array.from(bookingMap.values()).sort((a, b) => {
    if (a.startDate !== b.startDate) {
      return a.startDate.localeCompare(b.startDate);
    }
    return a.id - b.id;
  });

  return {
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    role: record.role,
    isActive: record.isActive,
    status: record.isActive ? "ACTIVE" : "LOCKED",
    createdAt: record.createdAt.toISOString(),
    activeBookings,
    lastModeration,
  };
}

export async function assertActiveAdmin(
  actor: AdminActor | null | undefined,
  db: DbClient,
): Promise<AdminActor> {
  requireRole(toRbacSession(actor), "ADMIN");
  const current = actor as AdminActor;

  const actorRecord = await adminUserRepository.findActorById(current.id, db);
  if (!actorRecord) {
    throw new AppError("ERR-SYS-003");
  }
  if (!actorRecord.isActive) {
    throw new AppError("ERR-USR-011");
  }
  if (actorRecord.role !== "ADMIN") {
    throw new AppError("ERR-USR-008");
  }

  return current;
}

async function loadFormattedUser(
  userId: number,
  tx: DbClient,
): Promise<AdminUserView> {
  const [userRecord, audits] = await Promise.all([
    adminUserRepository.findUserWithActiveBookingsById(userId, tx),
    adminUserRepository.listLatestUserModerationAudits([userId], tx),
  ]);
  if (!userRecord) {
    throw new AppError("ERR-SYS-001");
  }
  const latestMap = mapLatestAuditsByUserId(audits);
  return formatAdminUserView(userRecord, latestMap.get(userId) ?? null);
}

/**
 * E3-F4-T1: Lấy danh sách tài khoản kèm các lượt thuê đang hoạt động và vết kiểm toán gần nhất.
 */
export async function listAdminUsers(
  actor: AdminActor | null | undefined,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminUserView[]> {
  const db: DbClient = options?.tx ?? options?.db ?? prisma;
  await assertActiveAdmin(actor, db);

  const users = await adminUserRepository.listUsersWithActiveBookings(db);
  const audits = await adminUserRepository.listLatestUserModerationAudits(
    users.map((u) => u.id),
    db,
  );
  const latestByUserId = mapLatestAuditsByUserId(audits);

  return users.map((user) =>
    formatAdminUserView(user, latestByUserId.get(user.id) ?? null),
  );
}

/**
 * E3-F4-T1 (AC-013-01, AC-013-06, Q9, Q10):
 * Khóa tài khoản vi phạm (ACTIVE -> LOCKED), chặn nếu còn booking đang chạy (ERR-USR-024),
 * ghi AuditLog bất biến và phát NTF-012 cho người bị khóa.
 */
export async function lockUserAccount(
  actor: AdminActor | null | undefined,
  rawUserId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminUserView> {
  const rootDb: DbClient = options?.tx ?? options?.db ?? prisma;
  const admin = await assertActiveAdmin(actor, rootDb);
  const targetUserId = parseAdminUserId(rawUserId);
  const reason = parseAdminModerationReason(rawInput);

  async function executeLock(tx: Prisma.TransactionClient): Promise<AdminUserView> {
    const target = await adminUserRepository.findUserById(targetUserId, tx);
    if (!target) {
      throw new AppError("ERR-USR-004");
    }
    if (target.id === admin.id || target.role === "ADMIN") {
      throw new AppError("ERR-USR-008");
    }
    if (!target.isActive) {
      throw new AppError("ERR-SYS-002");
    }

    const activeBookings = await adminUserRepository.findActiveBookingsForUser(
      target.id,
      tx,
    );
    if (activeBookings.length > 0) {
      throw new AppError("ERR-USR-024");
    }

    const updated = await adminUserRepository.updateUserActiveState(tx, {
      userId: target.id,
      fromIsActive: true,
      toIsActive: false,
    });
    if (updated.count !== 1) {
      throw new AppError("ERR-SYS-002");
    }

    await adminUserRepository.createAuditLog(tx, {
      actorId: admin.id,
      action: "user.lock",
      entityId: String(target.id),
      detail: {
        reason,
        previousStatus: "ACTIVE",
        nextStatus: "LOCKED",
        targetEmail: target.email,
        targetRole: target.role,
      },
    });

    await emitNotification(tx, {
      userId: target.id,
      code: "NTF-012",
    });

    return loadFormattedUser(target.id, tx);
  }

  try {
    if (options?.tx) {
      return await executeLock(options.tx);
    }
    return await (options?.db ?? prisma).$transaction(executeLock, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isConcurrencyConflict(error)) {
      throw new AppError("ERR-SYS-002");
    }
    throw error;
  }
}

/**
 * E3-F4-T1 (AC-013-02, BR-013-05, Q10):
 * Mở khóa tài khoản (LOCKED -> ACTIVE), ghi AuditLog bất biến, không phát thông báo riêng.
 */
export async function unlockUserAccount(
  actor: AdminActor | null | undefined,
  rawUserId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminUserView> {
  const rootDb: DbClient = options?.tx ?? options?.db ?? prisma;
  const admin = await assertActiveAdmin(actor, rootDb);
  const targetUserId = parseAdminUserId(rawUserId);
  const reason = parseAdminModerationReason(rawInput);

  async function executeUnlock(
    tx: Prisma.TransactionClient,
  ): Promise<AdminUserView> {
    const target = await adminUserRepository.findUserById(targetUserId, tx);
    if (!target) {
      throw new AppError("ERR-USR-004");
    }
    if (target.id === admin.id || target.role === "ADMIN") {
      throw new AppError("ERR-USR-008");
    }
    if (target.isActive) {
      throw new AppError("ERR-SYS-002");
    }

    const updated = await adminUserRepository.updateUserActiveState(tx, {
      userId: target.id,
      fromIsActive: false,
      toIsActive: true,
    });
    if (updated.count !== 1) {
      throw new AppError("ERR-SYS-002");
    }

    await adminUserRepository.createAuditLog(tx, {
      actorId: admin.id,
      action: "user.unlock",
      entityId: String(target.id),
      detail: {
        reason,
        previousStatus: "LOCKED",
        nextStatus: "ACTIVE",
        targetEmail: target.email,
        targetRole: target.role,
      },
    });

    return loadFormattedUser(target.id, tx);
  }

  try {
    if (options?.tx) {
      return await executeUnlock(options.tx);
    }
    return await (options?.db ?? prisma).$transaction(executeUnlock, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isConcurrencyConflict(error)) {
      throw new AppError("ERR-SYS-002");
    }
    throw error;
  }
}
