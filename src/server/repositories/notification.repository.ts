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
    return db.notification.findMany({
      where: {
        userId,
        ...(options.unreadOnly ? { readAt: null } : {}),
      },
      include: notificationInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: options.limit,
    });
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
    return db.notification.findUnique({
      where: { id },
      include: notificationInclude,
    });
  },

  async markAsRead(
    id: number,
    readAt: Date,
    db: DbClient = prisma,
  ): Promise<NotificationRecord | null> {
    await db.notification.updateMany({
      where: { id, readAt: null },
      data: { readAt },
    });
    return db.notification.findUnique({
      where: { id },
      include: notificationInclude,
    });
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
