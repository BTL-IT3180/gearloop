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
  type AdminUserBookingRecord,
  type AdminUserRecord,
} from "../repositories/admin-user.repository";
import { bookingRepository } from "../repositories/booking.repository";
import { rowLockRepository } from "../repositories/row-lock.repository";
import { getClaimWindowHours } from "../utils/claim-window";
import { runTransactionWithRetry } from "../utils/transaction";
import {
  executeProtectedUserLockInTx,
  filterBookingsBlockingUserLock,
  USER_LOCK_BOOKINGS_QUERY_FILTER,
  type UserLockPolicyContext,
} from "./moderation-policy.service";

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

function mapBlockingBookingsByUserId(
  bookings: readonly AdminUserBookingRecord[],
  policyContext?: UserLockPolicyContext,
): Map<number, AdminActiveBookingSummary[]> {
  const blocking = filterBookingsBlockingUserLock(bookings, policyContext);
  const perUser = new Map<number, Map<number, AdminActiveBookingSummary>>();

  const addForUser = (
    userId: number,
    booking: AdminUserBookingRecord,
    userRoleInBooking: "RENTER" | "OWNER",
  ) => {
    let entries = perUser.get(userId);
    if (!entries) {
      entries = new Map<number, AdminActiveBookingSummary>();
      perUser.set(userId, entries);
    }
    if (!entries.has(booking.id)) {
      entries.set(booking.id, {
        id: booking.id,
        itemId: booking.item.id,
        itemTitle: booking.item.title,
        startDate: booking.startDate.toISOString().slice(0, 10),
        endDate: booking.endDate.toISOString().slice(0, 10),
        status: booking.status,
        userRoleInBooking,
      });
    }
  };

  for (const booking of blocking) {
    addForUser(booking.renterId, booking, "RENTER");
    addForUser(booking.item.ownerId, booking, "OWNER");
  }

  const result = new Map<number, AdminActiveBookingSummary[]>();
  for (const [userId, entries] of perUser.entries()) {
    const sorted = Array.from(entries.values()).sort((a, b) => {
      if (a.startDate !== b.startDate) {
        return a.startDate.localeCompare(b.startDate);
      }
      return a.id - b.id;
    });
    result.set(userId, sorted);
  }
  return result;
}

function formatAdminUserView(
  record: AdminUserRecord,
  activeBookings: AdminActiveBookingSummary[],
  lastModeration: AdminUserModerationAudit | null,
): AdminUserView {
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
  policyContext?: UserLockPolicyContext,
): Promise<AdminUserView> {
  const [userRecord, bookings, audits, policy] = await Promise.all([
    adminUserRepository.findUserById(userId, tx),
    adminUserRepository.listBookingsForUsers(
      [userId],
      tx,
      USER_LOCK_BOOKINGS_QUERY_FILTER,
    ),
    adminUserRepository.listLatestUserModerationAudits([userId], tx),
    policyContext?.claimWindowHours === undefined
      ? bookingRepository.findPolicyValue(tx, "claim_window_hours")
      : Promise.resolve(null),
  ]);
  if (!userRecord) {
    throw new AppError("ERR-SYS-001");
  }
  const claimWindowHours =
    policyContext?.claimWindowHours ?? getClaimWindowHours(policy?.value);
  const blockingByUserId = mapBlockingBookingsByUserId(bookings, {
    now: policyContext?.now ?? new Date(),
    claimWindowHours,
  });
  const latestMap = mapLatestAuditsByUserId(audits);
  return formatAdminUserView(
    userRecord,
    blockingByUserId.get(userId) ?? [],
    latestMap.get(userId) ?? null,
  );
}

/**
 * E3-F4-T1 & E4-F2-T4: Lấy danh sách tài khoản kèm các lượt thuê đang chặn khóa (Q9)
 * và vết kiểm toán gần nhất.
 */
export async function listAdminUsers(
  actor: AdminActor | null | undefined,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient; now?: Date },
): Promise<AdminUserView[]> {
  const db: DbClient = options?.tx ?? options?.db ?? prisma;
  await assertActiveAdmin(actor, db);

  const users = await adminUserRepository.listUsers(db);
  const userIds = users.map((user) => user.id);
  const [bookings, audits, policy] = await Promise.all([
    adminUserRepository.listBookingsForUsers(
      userIds,
      db,
      USER_LOCK_BOOKINGS_QUERY_FILTER,
    ),
    adminUserRepository.listLatestUserModerationAudits(userIds, db),
    bookingRepository.findPolicyValue(db, "claim_window_hours"),
  ]);
  const blockingByUserId = mapBlockingBookingsByUserId(bookings, {
    now: options?.now ?? new Date(),
    claimWindowHours: getClaimWindowHours(policy?.value),
  });
  const latestByUserId = mapLatestAuditsByUserId(audits);

  return users.map((user) =>
    formatAdminUserView(
      user,
      blockingByUserId.get(user.id) ?? [],
      latestByUserId.get(user.id) ?? null,
    ),
  );
}

/**
 * E3-F4-T1 & E4-F2-T4 (AC-013-01, AC-013-06, Q9, Q10):
 * Khóa tài khoản vi phạm (ACTIVE -> LOCKED) với khóa dòng theo thứ tự chuẩn
 * (User -> Item -> Booking -> DamageClaim), chặn ERR-USR-024 nếu còn lượt thuê
 * đang diễn ra hoặc RETURNED trong hạn claim_window_hours còn cọc HOLD / còn khiếu nại OPEN|UNDER_REVIEW,
 * ghi đúng 1 AuditLog và thông báo NTF-012 nguyên tử trong cùng transaction.
 */
export async function lockUserAccount(
  actor: AdminActor | null | undefined,
  rawUserId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient; now?: Date },
): Promise<AdminUserView> {
  const dbClient = options?.db ?? prisma;
  const rootDb: DbClient = options?.tx ?? dbClient;
  const admin = await assertActiveAdmin(actor, rootDb);
  const targetUserId = parseAdminUserId(rawUserId);
  const reason = parseAdminModerationReason(rawInput);
  const now = options?.now ?? new Date();

  async function executeLock(
    tx: Prisma.TransactionClient,
  ): Promise<AdminUserView> {
    const { target, claimWindowHours } = await executeProtectedUserLockInTx(tx, {
      targetUserId,
      actorId: admin.id,
      reason,
      now,
    });
    return loadFormattedUser(target.id, tx, { now, claimWindowHours });
  }

  if (options?.tx) {
    return executeLock(options.tx);
  }
  return runTransactionWithRetry(dbClient, executeLock, {
    isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  });
}

/**
 * E3-F4-T1 & E4-F2-T4 (AC-013-02, BR-013-05, Q10):
 * Mở khóa tài khoản (LOCKED -> ACTIVE) với khóa dòng User FOR NO KEY UPDATE,
 * ghi đúng 1 AuditLog bất biến, không phát thông báo riêng.
 */
export async function unlockUserAccount(
  actor: AdminActor | null | undefined,
  rawUserId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient; now?: Date },
): Promise<AdminUserView> {
  const dbClient = options?.db ?? prisma;
  const rootDb: DbClient = options?.tx ?? dbClient;
  const admin = await assertActiveAdmin(actor, rootDb);
  const targetUserId = parseAdminUserId(rawUserId);
  const reason = parseAdminModerationReason(rawInput);

  async function executeUnlock(
    tx: Prisma.TransactionClient,
  ): Promise<AdminUserView> {
    const [target] = await rowLockRepository.lockUsers(
      tx,
      [targetUserId],
      "NO_KEY_UPDATE",
    );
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

    return loadFormattedUser(target.id, tx, { now: options?.now });
  }

  if (options?.tx) {
    return executeUnlock(options.tx);
  }
  return runTransactionWithRetry(dbClient, executeUnlock, {
    isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  });
}
