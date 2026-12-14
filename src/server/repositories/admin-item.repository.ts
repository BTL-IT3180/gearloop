import type { ItemStatus, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";
import { ACTIVE_BOOKING_STATUSES } from "./admin-user.repository";

type DbClient = PrismaClient | Prisma.TransactionClient;

const itemListSelect = {
  id: true,
  title: true,
  status: true,
  replacementValueVnd: true,
  createdAt: true,
  category: {
    select: {
      id: true,
      name: true,
    },
  },
  owner: {
    select: {
      id: true,
      fullName: true,
      email: true,
      isActive: true,
    },
  },
  bookings: {
    where: {
      status: { in: [...ACTIVE_BOOKING_STATUSES] },
    },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    select: {
      id: true,
      status: true,
      startDate: true,
      endDate: true,
      renter: {
        select: {
          id: true,
          fullName: true,
        },
      },
    },
  },
} satisfies Prisma.ItemSelect;

export type AdminItemListRecord = Prisma.ItemGetPayload<{
  select: typeof itemListSelect;
}>;

export const adminItemRepository = {
  async listItemsWithActiveBookings(
    db: DbClient = prisma,
  ): Promise<AdminItemListRecord[]> {
    return db.item.findMany({
      orderBy: [{ status: "asc" }, { id: "asc" }],
      select: itemListSelect,
    });
  },

  async findItemById(id: number, db: DbClient = prisma) {
    return db.item.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        status: true,
        ownerId: true,
      },
    });
  },

  async findItemWithActiveBookingsById(id: number, db: DbClient = prisma) {
    return db.item.findUnique({
      where: { id },
      select: itemListSelect,
    });
  },

  async findActiveBookingsForItem(itemId: number, db: DbClient = prisma) {
    return db.booking.findMany({
      where: {
        itemId,
        status: { in: [...ACTIVE_BOOKING_STATUSES] },
      },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      select: {
        id: true,
        status: true,
        startDate: true,
        endDate: true,
      },
    });
  },

  async updateItemStatus(
    tx: Prisma.TransactionClient,
    params: {
      itemId: number;
      fromStatus: ItemStatus;
      toStatus: ItemStatus;
    },
  ) {
    return tx.item.updateMany({
      where: {
        id: params.itemId,
        status: params.fromStatus,
      },
      data: {
        status: params.toStatus,
      },
    });
  },

  async createAuditLog(
    tx: Prisma.TransactionClient,
    data: {
      actorId: number;
      action: "item.suspend" | "item.restore";
      entityId: string;
      detail: Prisma.InputJsonValue;
    },
  ) {
    return tx.auditLog.create({
      data: {
        actorId: data.actorId,
        action: data.action,
        entity: "Item",
        entityId: data.entityId,
        detail: data.detail,
      },
    });
  },

  async listLatestItemModerationAudits(
    itemIds: readonly number[],
    db: DbClient = prisma,
  ) {
    if (itemIds.length === 0) {
      return [];
    }
    return db.auditLog.findMany({
      where: {
        entity: "Item",
        action: { in: ["item.suspend", "item.restore"] },
        entityId: { in: itemIds.map(String) },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        actorId: true,
        action: true,
        entityId: true,
        detail: true,
        createdAt: true,
        actor: {
          select: {
            fullName: true,
          },
        },
      },
    });
  },
};
