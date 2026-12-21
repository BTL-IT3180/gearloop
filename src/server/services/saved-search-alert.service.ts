import { Prisma, type PrismaClient } from "@prisma/client";
import {
  MAX_SAVED_SEARCH_ALERTS_PER_RENTER,
  parseCreateSavedSearchAlertInput,
  parseSavedSearchAlertId,
} from "../../lib/validation/saved-search-alert";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { rowLockRepository } from "../repositories/row-lock.repository";
import {
  savedSearchAlertRepository,
  type SavedSearchAlertRecord,
} from "../repositories/saved-search-alert.repository";
import type { ServiceActor } from "../utils/actor";
import { runTransactionWithRetry } from "../utils/transaction";
import { assertActiveActor } from "./active-account.service";
import { emitNotification } from "./notification.service";

export type SavedSearchAlertView = {
  id: number;
  query: string | null;
  categoryId: number | null;
  categoryName: string | null;
  fromDate: string;
  toDate: string;
  consentAcceptedAt: string;
  createdAt: string;
};

export type MatchSavedSearchAlertsResult = {
  matchedAlertCount: number;
  deliveredCount: number;
  skippedDuplicateCount: number;
  notificationIds: number[];
};

function todayUtcString(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatSavedSearchAlert(
  record: SavedSearchAlertRecord,
): SavedSearchAlertView {
  return {
    id: record.id,
    query: record.query,
    categoryId: record.categoryId,
    categoryName: record.category?.name ?? null,
    fromDate: record.fromDate.toISOString().slice(0, 10),
    toDate: record.toDate.toISOString().slice(0, 10),
    consentAcceptedAt: record.consentAcceptedAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
  };
}

/**
 * Tạo cảnh báo tìm kiếm đã lưu cho chính Renter đang hoạt động (US-014, E-R6).
 * Chỉ lưu khi consentAccepted === true; không giữ ngày CalendarDay và không phát thông báo giả.
 */
export async function createSavedSearchAlert(
  actor: ServiceActor | null | undefined,
  rawInput: unknown,
  options?: { db?: PrismaClient; todayUtc?: string },
): Promise<SavedSearchAlertView> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveActor(actor, db, "RENTER");
  const input = parseCreateSavedSearchAlertInput(
    rawInput,
    options?.todayUtc ?? todayUtcString(),
  );

  const created = await runTransactionWithRetry(
    db,
    async (tx) => {
      const [lockedUser] = await rowLockRepository.lockUsers(
        tx,
        [renter.id],
        "NO_KEY_UPDATE",
      );
      if (!lockedUser) {
        throw new AppError("ERR-SYS-003");
      }
      if (!lockedUser.isActive) {
        throw new AppError("ERR-USR-011");
      }
      if (lockedUser.role !== "RENTER") {
        throw new AppError("ERR-USR-008");
      }

      if (input.categoryId !== null) {
        const category = await savedSearchAlertRepository.findCategoryById(
          input.categoryId,
          tx,
        );
        if (!category) {
          throw new AppError("ERR-USR-005", ["Danh mục hợp lệ"], 400);
        }
      }

      const existingCount = await savedSearchAlertRepository.countByRenter(
        renter.id,
        tx,
      );
      if (existingCount >= MAX_SAVED_SEARCH_ALERTS_PER_RENTER) {
        throw new AppError(
          "ERR-USR-005",
          [`Giới hạn tối đa ${MAX_SAVED_SEARCH_ALERTS_PER_RENTER} tìm kiếm được theo dõi`],
          400,
        );
      }

      return savedSearchAlertRepository.create(tx, {
        renterId: renter.id,
        query: input.query,
        categoryId: input.categoryId,
        fromDate: input.fromDate,
        toDate: input.toDate,
        consentAcceptedAt: new Date(),
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );

  return formatSavedSearchAlert(created);
}

/**
 * Liệt kê toàn bộ cảnh báo riêng tư của chính Renter đang đăng nhập (mới nhất trước).
 */
export async function listMySavedSearchAlerts(
  actor: ServiceActor | null | undefined,
  options?: { db?: PrismaClient },
): Promise<SavedSearchAlertView[]> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveActor(actor, db, "RENTER");
  const rows = await savedSearchAlertRepository.listByRenter(renter.id, db);
  return rows.map(formatSavedSearchAlert);
}

/**
 * Hủy đăng ký (xóa) cảnh báo thuộc quyền sở hữu của chính Renter đang đăng nhập.
 * Xóa SavedSearchAlertDelivery liên quan theo CASCADE nhưng giữ nguyên Notification đã gửi.
 */
export async function deleteSavedSearchAlert(
  actor: ServiceActor | null | undefined,
  rawId: unknown,
  options?: { db?: PrismaClient },
): Promise<{ id: number; unsubscribed: true }> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveActor(actor, db, "RENTER");
  const alertId = parseSavedSearchAlertId(rawId);

  return runTransactionWithRetry(
    db,
    async (tx) => {
      const existing = await savedSearchAlertRepository.findById(alertId, tx);
      if (!existing) {
        throw new AppError("ERR-USR-004");
      }
      if (existing.renterId !== renter.id) {
        throw new AppError("ERR-USR-008");
      }

      const deleted = await savedSearchAlertRepository.deleteById(alertId, tx);
      if (!deleted) {
        throw new AppError("ERR-USR-004");
      }

      return { id: deleted.id, unsubscribed: true };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}

async function deliverMatchInsideTx(
  tx: Prisma.TransactionClient,
  alertId: number,
  itemId: number,
  todayUtc: string,
): Promise<
  | { status: "skipped_ineligible" }
  | { status: "skipped_duplicate" }
  | { status: "delivered"; notificationId: number }
> {
  const item = await savedSearchAlertRepository.lockActiveItemForMatch(
    tx,
    itemId,
  );
  if (!item) {
    return { status: "skipped_ineligible" };
  }

  const eligibleAlert =
    await savedSearchAlertRepository.lockEligibleAlertForItem(
      tx,
      alertId,
      item,
      todayUtc,
    );
  if (!eligibleAlert) {
    return { status: "skipped_ineligible" };
  }

  const deliveryId = await savedSearchAlertRepository.claimDelivery(tx, {
    alertId: eligibleAlert.id,
    itemId: item.id,
  });
  if (deliveryId === null) {
    return { status: "skipped_duplicate" };
  }

  const notification = await emitNotification(tx, {
    userId: eligibleAlert.renterId,
    code: "NTF-014",
    itemId: item.id,
  });
  await savedSearchAlertRepository.attachNotificationToDelivery(tx, {
    deliveryId,
    notificationId: notification.id,
  });

  return { status: "delivered", notificationId: notification.id };
}

/**
 * Khớp một thiết bị với các cảnh báo đã lưu và phát tối đa 1 NTF-014 cho mỗi cặp (alertId, itemId).
 * Chỉ gửi khi item.status = ACTIVE, owner.isActive = true, renter là RENTER đang hoạt động
 * và MỌI ngày trong [fromDate, toDate] đều có CalendarDay kind = FREE.
 * An toàn khi thử lại (idempotent) và an toàn khi chạy song song / hủy đăng ký đồng thời.
 */
export async function matchSavedSearchAlertsForItem(
  itemId: number,
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient; todayUtc?: string },
): Promise<MatchSavedSearchAlertsResult> {
  const empty: MatchSavedSearchAlertsResult = {
    matchedAlertCount: 0,
    deliveredCount: 0,
    skippedDuplicateCount: 0,
    notificationIds: [],
  };

  if (!Number.isSafeInteger(itemId) || itemId < 1) {
    return empty;
  }

  const todayUtc = options?.todayUtc ?? todayUtcString();
  const db = options?.tx ?? options?.db ?? prisma;

  const itemSnapshot = await savedSearchAlertRepository.findItemForMatch(
    itemId,
    db,
  );
  if (
    !itemSnapshot ||
    itemSnapshot.status !== "ACTIVE" ||
    !itemSnapshot.ownerIsActive
  ) {
    return empty;
  }

  const candidateIds =
    await savedSearchAlertRepository.findMatchingAlertIdsForItem(
      db,
      itemSnapshot,
      todayUtc,
    );
  if (candidateIds.length === 0) {
    return empty;
  }

  let matchedAlertCount = 0;
  let deliveredCount = 0;
  let skippedDuplicateCount = 0;
  const notificationIds: number[] = [];

  for (const alertId of candidateIds) {
    const outcome = options?.tx
      ? await deliverMatchInsideTx(options.tx, alertId, itemId, todayUtc)
      : await runTransactionWithRetry(
          options?.db ?? prisma,
          (tx) => deliverMatchInsideTx(tx, alertId, itemId, todayUtc),
          { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
        );

    if (outcome.status === "delivered") {
      matchedAlertCount += 1;
      deliveredCount += 1;
      notificationIds.push(outcome.notificationId);
    } else if (outcome.status === "skipped_duplicate") {
      matchedAlertCount += 1;
      skippedDuplicateCount += 1;
    }
  }

  return {
    matchedAlertCount,
    deliveredCount,
    skippedDuplicateCount,
    notificationIds,
  };
}
