import { Prisma, type ItemStatus, type PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export const savedSearchAlertSelect = {
  id: true,
  renterId: true,
  query: true,
  categoryId: true,
  fromDate: true,
  toDate: true,
  consentAcceptedAt: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
} satisfies Prisma.SavedSearchAlertSelect;

export type SavedSearchAlertRecord = Prisma.SavedSearchAlertGetPayload<{
  select: typeof savedSearchAlertSelect;
}>;

export type MatchableItemSnapshot = {
  id: number;
  ownerId: number;
  ownerIsActive: boolean;
  categoryId: number;
  title: string;
  description: string | null;
  status: ItemStatus;
};

export type LockedMatchingAlertRow = {
  id: number;
  renterId: number;
};

function utcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

// Điều kiện khớp từ khóa & độ phủ ngày FREE dùng chung giữa bước tìm ứng viên và bước khóa xác minh lại.
// Dùng chr(92) thay cho backslash literal để tránh sai khác thoát ký tự giữa JS, Prisma và PostgreSQL.
function buildAlertMatchConditions(
  item: Pick<MatchableItemSnapshot, "id" | "ownerId" | "categoryId" | "title" | "description">,
  todayUtc: string,
): Prisma.Sql {
  const description = item.description ?? "";
  return Prisma.sql`
    u.role = 'RENTER'
    AND u."isActive" = true
    AND a."renterId" <> ${item.ownerId}
    AND a."toDate" >= ${todayUtc}::date
    AND (a."categoryId" IS NULL OR a."categoryId" = ${item.categoryId})
    AND (
      a.query IS NULL
      OR ${item.title} ILIKE (
        '%' || replace(replace(replace(a.query, chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_') || '%'
      ) ESCAPE chr(92)
      OR ${description} ILIKE (
        '%' || replace(replace(replace(a.query, chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_') || '%'
      ) ESCAPE chr(92)
    )
    AND (
      SELECT COUNT(*)
      FROM "CalendarDay" cd
      WHERE cd."itemId" = ${item.id}
        AND cd.kind = 'FREE'
        AND cd.date BETWEEN a."fromDate" AND a."toDate"
    ) = (a."toDate" - a."fromDate" + 1)
  `;
}

export const savedSearchAlertRepository = {
  async findCategoryById(
    categoryId: number,
    db: DbClient = prisma,
  ): Promise<{ id: number; name: string } | null> {
    return db.category.findUnique({
      where: { id: categoryId },
      select: { id: true, name: true },
    });
  },

  async countByRenter(
    renterId: number,
    db: DbClient = prisma,
  ): Promise<number> {
    return db.savedSearchAlert.count({
      where: { renterId },
    });
  },

  async create(
    tx: DbClient,
    input: {
      renterId: number;
      query: string | null;
      categoryId: number | null;
      fromDate: string;
      toDate: string;
      consentAcceptedAt: Date;
    },
  ): Promise<SavedSearchAlertRecord> {
    return tx.savedSearchAlert.create({
      data: {
        renterId: input.renterId,
        query: input.query,
        categoryId: input.categoryId,
        fromDate: utcDate(input.fromDate),
        toDate: utcDate(input.toDate),
        consentAcceptedAt: input.consentAcceptedAt,
      },
      select: savedSearchAlertSelect,
    });
  },

  async listByRenter(
    renterId: number,
    db: DbClient = prisma,
  ): Promise<SavedSearchAlertRecord[]> {
    return db.savedSearchAlert.findMany({
      where: { renterId },
      select: savedSearchAlertSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  },

  async findById(
    id: number,
    db: DbClient = prisma,
  ): Promise<SavedSearchAlertRecord | null> {
    return db.savedSearchAlert.findUnique({
      where: { id },
      select: savedSearchAlertSelect,
    });
  },

  async deleteById(
    id: number,
    tx: DbClient = prisma,
  ): Promise<{ id: number } | null> {
    const result = await tx.savedSearchAlert.deleteMany({
      where: { id },
    });
    return result.count > 0 ? { id } : null;
  },

  async findItemForMatch(
    itemId: number,
    db: DbClient = prisma,
  ): Promise<MatchableItemSnapshot | null> {
    const item = await db.item.findUnique({
      where: { id: itemId },
      select: {
        id: true,
        ownerId: true,
        categoryId: true,
        title: true,
        description: true,
        status: true,
        owner: { select: { isActive: true } },
      },
    });
    if (!item) return null;
    return {
      id: item.id,
      ownerId: item.ownerId,
      ownerIsActive: item.owner.isActive,
      categoryId: item.categoryId,
      title: item.title,
      description: item.description,
      status: item.status,
    };
  },

  async lockActiveItemForMatch(
    tx: Prisma.TransactionClient,
    itemId: number,
  ): Promise<MatchableItemSnapshot | null> {
    const rows = await tx.$queryRaw<MatchableItemSnapshot[]>`
      SELECT
        i.id,
        i."ownerId",
        u."isActive" AS "ownerIsActive",
        i."categoryId",
        i.title,
        i.description,
        i.status
      FROM "Item" i
      JOIN "User" u ON u.id = i."ownerId"
      WHERE i.id = ${itemId}
        AND i.status = 'ACTIVE'
        AND u."isActive" = true
      FOR SHARE OF i
    `;
    return rows[0] ?? null;
  },

  async findMatchingAlertIdsForItem(
    db: DbClient,
    item: Pick<MatchableItemSnapshot, "id" | "ownerId" | "categoryId" | "title" | "description">,
    todayUtc: string,
  ): Promise<number[]> {
    const conditions = buildAlertMatchConditions(item, todayUtc);
    const rows = await db.$queryRaw<{ id: number }[]>`
      SELECT a.id
      FROM "SavedSearchAlert" a
      JOIN "User" u ON u.id = a."renterId"
      WHERE ${conditions}
      ORDER BY a.id ASC
    `;
    return rows.map((row) => row.id);
  },

  async lockEligibleAlertForItem(
    tx: Prisma.TransactionClient,
    alertId: number,
    item: Pick<MatchableItemSnapshot, "id" | "ownerId" | "categoryId" | "title" | "description">,
    todayUtc: string,
  ): Promise<LockedMatchingAlertRow | null> {
    const conditions = buildAlertMatchConditions(item, todayUtc);
    const rows = await tx.$queryRaw<LockedMatchingAlertRow[]>`
      SELECT a.id, a."renterId"
      FROM "SavedSearchAlert" a
      JOIN "User" u ON u.id = a."renterId"
      WHERE a.id = ${alertId}
        AND ${conditions}
      FOR KEY SHARE OF a
    `;
    return rows[0] ?? null;
  },

  async claimDelivery(
    tx: Prisma.TransactionClient,
    input: { alertId: number; itemId: number },
  ): Promise<number | null> {
    const rows = await tx.$queryRaw<{ id: number }[]>`
      INSERT INTO "SavedSearchAlertDelivery" ("alertId", "itemId")
      VALUES (${input.alertId}, ${input.itemId})
      ON CONFLICT ("alertId", "itemId") DO NOTHING
      RETURNING id
    `;
    return rows[0]?.id ?? null;
  },

  async attachNotificationToDelivery(
    tx: Prisma.TransactionClient,
    input: { deliveryId: number; notificationId: number },
  ): Promise<void> {
    await tx.savedSearchAlertDelivery.update({
      where: { id: input.deliveryId },
      data: { notificationId: input.notificationId },
    });
  },
};
