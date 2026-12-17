import {
  Prisma,
  type BookingStatus,
  type ItemStatus,
  type PrismaClient,
} from "@prisma/client";
import {
  parseAdminItemId,
  parseAdminModerationReason,
} from "../../lib/validation/admin-item";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import {
  adminItemRepository,
  type AdminItemBookingRecord,
  type AdminItemRecord,
} from "../repositories/admin-item.repository";
import { rowLockRepository } from "../repositories/row-lock.repository";
import { runTransactionWithRetry } from "../utils/transaction";
import { assertActiveAdmin, type AdminActor } from "./admin-user.service";
import {
  assertItemCanBeSuspendedByAdmin,
  filterBookingsBlockingAdminItemSuspend,
  ITEM_MODERATION_BOOKINGS_QUERY_FILTER,
} from "./moderation-policy.service";
import { emitNotification } from "./notification.service";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type AdminItemActiveBookingSummary = {
  id: number;
  startDate: string;
  endDate: string;
  status: BookingStatus;
  renterName: string;
};

export type AdminItemModerationAudit = {
  action: "item.suspend" | "item.restore";
  reason: string | null;
  actorId: number | null;
  actorName: string | null;
  createdAt: string;
};

export type AdminItemView = {
  id: number;
  title: string;
  status: ItemStatus;
  replacementValueVnd: number;
  createdAt: string;
  category: {
    id: number;
    name: string;
  };
  owner: {
    id: number;
    fullName: string;
    email: string;
    isActive: boolean;
  };
  activeBookings: AdminItemActiveBookingSummary[];
  lastModeration: AdminItemModerationAudit | null;
};

type ItemAuditRecord = Awaited<
  ReturnType<typeof adminItemRepository.listLatestItemModerationAudits>
>[number];

function extractAuditReason(detail: Prisma.JsonValue | null): string | null {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
    return null;
  }
  const candidate = (detail as Record<string, unknown>).reason;
  return typeof candidate === "string" && candidate.trim() ? candidate : null;
}

function mapLatestAuditsByItemId(
  audits: readonly ItemAuditRecord[],
): Map<number, AdminItemModerationAudit> {
  const byItemId = new Map<number, AdminItemModerationAudit>();
  for (const audit of audits) {
    if (!audit.entityId) continue;
    const itemId = Number(audit.entityId);
    if (!Number.isSafeInteger(itemId) || byItemId.has(itemId)) continue;
    if (audit.action !== "item.suspend" && audit.action !== "item.restore") {
      continue;
    }
    byItemId.set(itemId, {
      action: audit.action,
      reason: extractAuditReason(audit.detail),
      actorId: audit.actorId,
      actorName: audit.actor?.fullName ?? null,
      createdAt: audit.createdAt.toISOString(),
    });
  }
  return byItemId;
}

function mapBlockingBookingsByItemId(
  bookings: readonly AdminItemBookingRecord[],
): Map<number, AdminItemActiveBookingSummary[]> {
  const blocking = filterBookingsBlockingAdminItemSuspend(bookings);
  const byItemId = new Map<number, AdminItemActiveBookingSummary[]>();

  for (const booking of blocking) {
    let entries = byItemId.get(booking.itemId);
    if (!entries) {
      entries = [];
      byItemId.set(booking.itemId, entries);
    }
    entries.push({
      id: booking.id,
      startDate: booking.startDate.toISOString().slice(0, 10),
      endDate: booking.endDate.toISOString().slice(0, 10),
      status: booking.status,
      renterName: booking.renter.fullName,
    });
  }

  for (const entries of byItemId.values()) {
    entries.sort((a, b) => {
      if (a.startDate !== b.startDate) {
        return a.startDate.localeCompare(b.startDate);
      }
      return a.id - b.id;
    });
  }
  return byItemId;
}

function formatAdminItemView(
  record: AdminItemRecord,
  activeBookings: AdminItemActiveBookingSummary[],
  lastModeration: AdminItemModerationAudit | null,
): AdminItemView {
  return {
    id: record.id,
    title: record.title,
    status: record.status,
    replacementValueVnd: record.replacementValueVnd,
    createdAt: record.createdAt.toISOString(),
    category: record.category,
    owner: record.owner,
    activeBookings,
    lastModeration,
  };
}

async function loadFormattedItem(
  itemId: number,
  tx: DbClient,
): Promise<AdminItemView> {
  const [itemRecord, bookings, audits] = await Promise.all([
    adminItemRepository.findItemDetailById(itemId, tx),
    adminItemRepository.listBookingsForItems(
      [itemId],
      tx,
      ITEM_MODERATION_BOOKINGS_QUERY_FILTER,
    ),
    adminItemRepository.listLatestItemModerationAudits([itemId], tx),
  ]);
  if (!itemRecord) {
    throw new AppError("ERR-SYS-001");
  }
  const blockingByItemId = mapBlockingBookingsByItemId(bookings);
  const latestMap = mapLatestAuditsByItemId(audits);
  return formatAdminItemView(
    itemRecord,
    blockingByItemId.get(itemId) ?? [],
    latestMap.get(itemId) ?? null,
  );
}

/**
 * E3-F4-T2 & E4-F2-T4: Lấy danh sách tin đăng kèm lượt thuê đang chặn đình chỉ (Q9)
 * và vết kiểm toán gần nhất.
 */
export async function listAdminItems(
  actor: AdminActor | null | undefined,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminItemView[]> {
  const db: DbClient = options?.tx ?? options?.db ?? prisma;
  await assertActiveAdmin(actor, db);

  const items = await adminItemRepository.listItems(db);
  const itemIds = items.map((item) => item.id);
  const [bookings, audits] = await Promise.all([
    adminItemRepository.listBookingsForItems(
      itemIds,
      db,
      ITEM_MODERATION_BOOKINGS_QUERY_FILTER,
    ),
    adminItemRepository.listLatestItemModerationAudits(itemIds, db),
  ]);
  const blockingByItemId = mapBlockingBookingsByItemId(bookings);
  const latestByItemId = mapLatestAuditsByItemId(audits);

  return items.map((item) =>
    formatAdminItemView(
      item,
      blockingByItemId.get(item.id) ?? [],
      latestByItemId.get(item.id) ?? null,
    ),
  );
}

/**
 * E3-F4-T2 & E4-F2-T4 (AC-013-03, AC-013-07, BR-013-02/04/05, Q9, Q10):
 * Đình chỉ tin đăng vi phạm (ACTIVE -> SUSPENDED) với khóa dòng theo thứ tự chuẩn
 * (Item -> Booking), chặn ERR-USR-020 nếu còn booking đang chạy (DEPOSIT_HELD/APPROVED/PICKED_UP/RETURN_PENDING),
 * cho phép khi chỉ còn RETURNED/CLOSED/RESOLVED/CANCELLED (Bảng T2 (b)),
 * ghi đúng 1 AuditLog và thông báo NTF-013 nguyên tử trong cùng transaction.
 */
export async function suspendItemListing(
  actor: AdminActor | null | undefined,
  rawItemId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminItemView> {
  const dbClient = options?.db ?? prisma;
  const rootDb: DbClient = options?.tx ?? dbClient;
  const admin = await assertActiveAdmin(actor, rootDb);
  const itemId = parseAdminItemId(rawItemId);
  const reason = parseAdminModerationReason(rawInput);

  async function executeSuspend(
    tx: Prisma.TransactionClient,
  ): Promise<AdminItemView> {
    const [target] = await rowLockRepository.lockItems(
      tx,
      [itemId],
      "NO_KEY_UPDATE",
    );
    if (!target) {
      throw new AppError("ERR-USR-004");
    }
    if (target.status !== "ACTIVE") {
      throw new AppError("ERR-SYS-002");
    }

    await rowLockRepository.lockBookingsForItem(tx, target.id, "SHARE");
    const bookings = await adminItemRepository.listBookingsForItems(
      [target.id],
      tx,
      ITEM_MODERATION_BOOKINGS_QUERY_FILTER,
    );
    assertItemCanBeSuspendedByAdmin(bookings);

    const updated = await adminItemRepository.updateItemStatus(tx, {
      itemId: target.id,
      fromStatus: "ACTIVE",
      toStatus: "SUSPENDED",
    });
    if (updated.count !== 1) {
      throw new AppError("ERR-SYS-002");
    }

    await adminItemRepository.createAuditLog(tx, {
      actorId: admin.id,
      action: "item.suspend",
      entityId: String(target.id),
      detail: {
        reason,
        previousStatus: "ACTIVE",
        nextStatus: "SUSPENDED",
        itemTitle: target.title,
        ownerId: target.ownerId,
      },
    });

    await emitNotification(tx, {
      userId: target.ownerId,
      code: "NTF-013",
      itemId: target.id,
    });

    return loadFormattedItem(target.id, tx);
  }

  if (options?.tx) {
    return executeSuspend(options.tx);
  }
  return runTransactionWithRetry(dbClient, executeSuspend, {
    isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  });
}

/**
 * E3-F4-T2 & E4-F2-T4 (AC-013-04, BR-013-02/05, Q10):
 * Khôi phục tin đăng đã bị Admin đình chỉ (SUSPENDED -> ACTIVE) với khóa dòng Item FOR NO KEY UPDATE,
 * ghi đúng 1 AuditLog bất biến, không phát thông báo riêng.
 */
export async function restoreItemListing(
  actor: AdminActor | null | undefined,
  rawItemId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminItemView> {
  const dbClient = options?.db ?? prisma;
  const rootDb: DbClient = options?.tx ?? dbClient;
  const admin = await assertActiveAdmin(actor, rootDb);
  const itemId = parseAdminItemId(rawItemId);
  const reason = parseAdminModerationReason(rawInput);

  async function executeRestore(
    tx: Prisma.TransactionClient,
  ): Promise<AdminItemView> {
    const [target] = await rowLockRepository.lockItems(
      tx,
      [itemId],
      "NO_KEY_UPDATE",
    );
    if (!target) {
      throw new AppError("ERR-USR-004");
    }
    if (target.status !== "SUSPENDED") {
      throw new AppError("ERR-SYS-002");
    }

    const updated = await adminItemRepository.updateItemStatus(tx, {
      itemId: target.id,
      fromStatus: "SUSPENDED",
      toStatus: "ACTIVE",
    });
    if (updated.count !== 1) {
      throw new AppError("ERR-SYS-002");
    }

    await adminItemRepository.createAuditLog(tx, {
      actorId: admin.id,
      action: "item.restore",
      entityId: String(target.id),
      detail: {
        reason,
        previousStatus: "SUSPENDED",
        nextStatus: "ACTIVE",
        itemTitle: target.title,
        ownerId: target.ownerId,
      },
    });

    return loadFormattedItem(target.id, tx);
  }

  if (options?.tx) {
    return executeRestore(options.tx);
  }
  return runTransactionWithRetry(dbClient, executeRestore, {
    isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  });
}
