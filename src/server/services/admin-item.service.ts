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
  type AdminItemListRecord,
} from "../repositories/admin-item.repository";
import { assertActiveAdmin, type AdminActor } from "./admin-user.service";
import { isConcurrencyConflict } from "./booking.service";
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

function formatAdminItemView(
  record: AdminItemListRecord,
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
    activeBookings: record.bookings.map((booking) => ({
      id: booking.id,
      startDate: booking.startDate.toISOString().slice(0, 10),
      endDate: booking.endDate.toISOString().slice(0, 10),
      status: booking.status,
      renterName: booking.renter.fullName,
    })),
    lastModeration,
  };
}

async function loadFormattedItem(
  itemId: number,
  tx: DbClient,
): Promise<AdminItemView> {
  const [itemRecord, audits] = await Promise.all([
    adminItemRepository.findItemWithActiveBookingsById(itemId, tx),
    adminItemRepository.listLatestItemModerationAudits([itemId], tx),
  ]);
  if (!itemRecord) {
    throw new AppError("ERR-SYS-001");
  }
  const latestMap = mapLatestAuditsByItemId(audits);
  return formatAdminItemView(itemRecord, latestMap.get(itemId) ?? null);
}

/**
 * E3-F4-T2: Lấy danh sách tin đăng kèm lượt thuê đang diễn ra và vết kiểm toán gần nhất.
 */
export async function listAdminItems(
  actor: AdminActor | null | undefined,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminItemView[]> {
  const db: DbClient = options?.tx ?? options?.db ?? prisma;
  await assertActiveAdmin(actor, db);

  const items = await adminItemRepository.listItemsWithActiveBookings(db);
  const audits = await adminItemRepository.listLatestItemModerationAudits(
    items.map((item) => item.id),
    db,
  );
  const latestByItemId = mapLatestAuditsByItemId(audits);

  return items.map((item) =>
    formatAdminItemView(item, latestByItemId.get(item.id) ?? null),
  );
}

/**
 * E3-F4-T2 (AC-013-03, AC-013-07, BR-013-02/04/05, Q9, Q10):
 * Ẩn tin đăng vi phạm (ACTIVE -> SUSPENDED), chặn nếu còn booking đang chạy (ERR-USR-020),
 * ghi AuditLog bất biến và phát NTF-013 cho chủ thiết bị.
 */
export async function suspendItemListing(
  actor: AdminActor | null | undefined,
  rawItemId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminItemView> {
  const rootDb: DbClient = options?.tx ?? options?.db ?? prisma;
  const admin = await assertActiveAdmin(actor, rootDb);
  const itemId = parseAdminItemId(rawItemId);
  const reason = parseAdminModerationReason(rawInput);

  async function executeSuspend(
    tx: Prisma.TransactionClient,
  ): Promise<AdminItemView> {
    const target = await adminItemRepository.findItemById(itemId, tx);
    if (!target) {
      throw new AppError("ERR-USR-004");
    }
    if (target.status !== "ACTIVE") {
      throw new AppError("ERR-SYS-002");
    }

    const activeBookings = await adminItemRepository.findActiveBookingsForItem(
      target.id,
      tx,
    );
    if (activeBookings.length > 0) {
      throw new AppError("ERR-USR-020");
    }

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

  try {
    if (options?.tx) {
      return await executeSuspend(options.tx);
    }
    return await (options?.db ?? prisma).$transaction(executeSuspend, {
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
 * E3-F4-T2 (AC-013-04, BR-013-02/05, Q10):
 * Bỏ ẩn tin đăng đã bị Admin tạm ẩn (SUSPENDED -> ACTIVE), ghi AuditLog, không phát thông báo riêng.
 */
export async function restoreItemListing(
  actor: AdminActor | null | undefined,
  rawItemId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminItemView> {
  const rootDb: DbClient = options?.tx ?? options?.db ?? prisma;
  const admin = await assertActiveAdmin(actor, rootDb);
  const itemId = parseAdminItemId(rawItemId);
  const reason = parseAdminModerationReason(rawInput);

  async function executeRestore(
    tx: Prisma.TransactionClient,
  ): Promise<AdminItemView> {
    const target = await adminItemRepository.findItemById(itemId, tx);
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

  try {
    if (options?.tx) {
      return await executeRestore(options.tx);
    }
    return await (options?.db ?? prisma).$transaction(executeRestore, {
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
