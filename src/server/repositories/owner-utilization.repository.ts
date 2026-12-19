import type { CalendarDayKind, ItemStatus, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

export type OwnerItemSummaryRow = {
  id: number;
  title: string;
  status: ItemStatus;
};

export type CalendarDayKindCountRow = {
  itemId: number;
  kind: CalendarDayKind;
  count: number;
};

export const ownerUtilizationRepository = {
  async findOwnerItemById(
    ownerId: number,
    itemId: number,
    db: PrismaClient = prisma,
  ): Promise<OwnerItemSummaryRow | null> {
    return db.item.findFirst({
      where: { id: itemId, ownerId },
      select: { id: true, title: true, status: true },
    });
  },

  async listOwnerItemsPage(
    params: {
      ownerId: number;
      itemId?: number;
      page: number;
      limit: number;
    },
    db: PrismaClient = prisma,
  ): Promise<{ items: OwnerItemSummaryRow[]; totalItems: number }> {
    const where = {
      ownerId: params.ownerId,
      ...(params.itemId !== undefined ? { id: params.itemId } : {}),
    };
    const [totalItems, items] = await Promise.all([
      db.item.count({ where }),
      db.item.findMany({
        where,
        orderBy: [{ id: "asc" }],
        skip: (params.page - 1) * params.limit,
        take: params.limit,
        select: { id: true, title: true, status: true },
      }),
    ]);
    return { items, totalItems };
  },

  async aggregateCalendarDaysByItem(
    params: {
      itemIds: readonly number[];
      fromDate: Date;
      toDate: Date;
    },
    db: PrismaClient = prisma,
  ): Promise<CalendarDayKindCountRow[]> {
    if (params.itemIds.length === 0) {
      return [];
    }
    const grouped = await db.calendarDay.groupBy({
      by: ["itemId", "kind"],
      where: {
        itemId: { in: [...params.itemIds] },
        date: { gte: params.fromDate, lte: params.toDate },
      },
      _count: { _all: true },
    });
    return grouped.map((row) => ({
      itemId: row.itemId,
      kind: row.kind,
      count: row._count._all,
    }));
  },
};
