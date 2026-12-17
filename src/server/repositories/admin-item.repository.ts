import type {
  BookingStatus,
  ItemStatus,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

const itemDetailSelect = {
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
} satisfies Prisma.ItemSelect;

const itemBookingRecordSelect = {
  id: true,
  itemId: true,
  startDate: true,
  endDate: true,
  status: true,
  renter: {
    select: {
      id: true,
      fullName: true,
    },
  },
} satisfies Prisma.BookingSelect;

export type AdminItemRecord = Prisma.ItemGetPayload<{
  select: typeof itemDetailSelect;
}>;

export type AdminItemBookingRecord = Prisma.BookingGetPayload<{
  select: typeof itemBookingRecordSelect;
}>;

export type ItemBookingsQueryFilter = {
  statuses?: readonly BookingStatus[];
};

export const adminItemRepository = {
  async listItems(db: DbClient = prisma): Promise<AdminItemRecord[]> {
    return db.item.findMany({
      orderBy: [{ status: "asc" }, { id: "asc" }],
      select: itemDetailSelect,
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

  async findItemDetailById(
    id: number,
    db: DbClient = prisma,
  ): Promise<AdminItemRecord | null> {
    return db.item.findUnique({
      where: { id },
      select: itemDetailSelect,
    });
  },

  async listBookingsForItems(
    itemIds: readonly number[],
    db: DbClient = prisma,
    filter?: ItemBookingsQueryFilter,
  ): Promise<AdminItemBookingRecord[]> {
    if (itemIds.length === 0) {
      return [];
    }
    return db.booking.findMany({
      where: {
        itemId: { in: [...itemIds] },
        ...(filter?.statuses && filter.statuses.length > 0
          ? { status: { in: [...filter.statuses] } }
          : {}),
      },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      select: itemBookingRecordSelect,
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
