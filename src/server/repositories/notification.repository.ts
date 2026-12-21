import { Prisma, type PrismaClient } from "@prisma/client";
import type { NotificationCode, NotificationRecord } from "../../lib/notifications";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type CreateNotificationRecordInput = {
  userId: number;
  code: NotificationCode;
  bookingId?: number | null;
  itemId?: number | null;
};

export type ListNotificationsOptions = {
  limit: number;
  skip?: number;
  unreadOnly?: boolean;
};

const notificationInclude = {
  booking: {
    select: {
      id: true,
      status: true,
      startDate: true,
      endDate: true,
      totalVnd: true,
      depositVnd: true,
      rentalRefundPolicyVnd: true,
      claims: {
        orderBy: [{ resolvedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
        take: 1,
        select: { id: true, status: true, amountAwardedVnd: true },
      },
      ledgerEntries: {
        where: {
          eventKey: { startsWith: "claim:" },
          type: { in: ["DEDUCT", "RELEASE"] },
        },
        orderBy: { id: "desc" },
        take: 1,
        select: { eventKey: true, reason: true },
      },
      renter: { select: { id: true, fullName: true } },
      item: { select: { id: true, title: true, status: true, ownerId: true } },
    },
  },
  item: {
    select: {
      id: true,
      title: true,
      status: true,
    },
  },
} satisfies Prisma.NotificationInclude;

async function attachClaimResolutionReasons(
  records: NotificationRecord[],
  db: DbClient,
): Promise<NotificationRecord[]> {
  const claimIds = Array.from(
    new Set(
      records
        .filter((r) => r.code === "NTF-011")
        .map((r) => r.booking?.claims?.[0]?.id)
        .filter((id): id is number => typeof id === "number"),
    ),
  );
  if (claimIds.length === 0) return records;

  const logs = await db.auditLog.findMany({
    where: {
      entity: "DamageClaim",
      action: "claim.resolve",
      entityId: { in: claimIds.map(String) },
    },
    orderBy: { id: "desc" },
    select: { entityId: true, detail: true },
  });

  const reasonMap = new Map<number, string>();
  for (const log of logs) {
    const id = Number(log.entityId);
    if (!Number.isSafeInteger(id) || reasonMap.has(id)) continue;
    const detail = log.detail;
    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
      const reason = (detail as { reason?: unknown }).reason;
      if (typeof reason === "string" && reason.trim()) {
        reasonMap.set(id, reason.trim());
      }
    }
  }

  return records.map((r) => {
    const claim = r.booking?.claims?.[0];
    if (r.code !== "NTF-011" || !r.booking || !claim) return r;
    const resolutionReason = reasonMap.get(claim.id) ?? null;
    return {
      ...r,
      booking: {
        ...r.booking,
        claims: [{ ...claim, resolutionReason }],
      },
    };
  });
}

export const notificationRepository = {
  async create(
    tx: DbClient,
    input: CreateNotificationRecordInput,
  ): Promise<NotificationRecord> {
    return tx.notification.create({
      data: {
        userId: input.userId,
        code: input.code,
        bookingId: input.bookingId ?? null,
        itemId: input.itemId ?? null,
      },
      include: notificationInclude,
    });
  },

  async createMany(
    tx: DbClient,
    inputs: readonly CreateNotificationRecordInput[],
  ): Promise<number> {
    if (inputs.length === 0) return 0;
    const result = await tx.notification.createMany({
      data: inputs.map((input) => ({
        userId: input.userId,
        code: input.code,
        bookingId: input.bookingId ?? null,
        itemId: input.itemId ?? null,
      })),
    });
    return result.count;
  },

  async listByUser(
    userId: number,
    options: ListNotificationsOptions,
    db: DbClient = prisma,
  ): Promise<NotificationRecord[]> {
    const records = await db.notification.findMany({
      where: {
        userId,
        ...(options.unreadOnly ? { readAt: null } : {}),
      },
      include: notificationInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: options.skip ?? 0,
      take: options.limit,
    });
    return attachClaimResolutionReasons(records, db);
  },

  async countByUser(userId: number, db: DbClient = prisma) {
    const counts = await db.notification.count({
      where: { userId },
      select: { _all: true, readAt: true },
    });
    // COUNT(readAt) chỉ tính các thông báo đã đọc.
    return { total: counts._all, unreadCount: counts._all - counts.readAt };
  },

  async countUnreadByUser(
    userId: number,
    db: DbClient = prisma,
  ): Promise<number> {
    return db.notification.count({
      where: { userId, readAt: null },
    });
  },

  async findById(
    id: number,
    db: DbClient = prisma,
  ): Promise<NotificationRecord | null> {
    const record = await db.notification.findUnique({
      where: { id },
      include: notificationInclude,
    });
    if (!record) return null;
    const [enriched] = await attachClaimResolutionReasons([record], db);
    return enriched ?? record;
  },

  async markAsRead(
    id: number,
    readAt: Date,
    userId?: number,
    db: DbClient = prisma,
  ): Promise<NotificationRecord | null> {
    await db.notification.updateMany({
      where: { id, readAt: null, ...(userId !== undefined ? { userId } : {}) },
      data: { readAt },
    });
    const record = await db.notification.findUnique({
      where: { id },
      include: notificationInclude,
    });
    if (!record) return null;
    const [enriched] = await attachClaimResolutionReasons([record], db);
    return enriched ?? record;
  },

  async markAllAsRead(
    userId: number,
    readAt: Date,
    db: DbClient = prisma,
  ): Promise<number> {
    const result = await db.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt },
    });
    return result.count;
  },
};
