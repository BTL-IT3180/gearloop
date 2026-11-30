import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type CreateItemRecordInput = {
  ownerId: number;
  categoryId: number;
  title: string;
  description: string;
  replacementValueVnd: number;
  pricePerDayVnd: number;
  depositPercent: number;
  photoUrls: readonly string[];
  calendarDates: readonly Date[];
};

const itemSummaryInclude = {
  category: { select: { id: true, name: true } },
  photos: {
    select: { id: true, url: true, isBaseline: true },
    orderBy: { id: "asc" as const },
  },
  rateTiers: {
    select: { id: true, minDays: true, maxDays: true, pricePerDayVnd: true },
    orderBy: { minDays: "asc" as const },
  },
  depositPolicy: { select: { id: true, percent: true } },
  _count: { select: { calendarDays: true } },
};

export const itemRepository = {
  async listCategories(db: DbClient = prisma) {
    return db.category.findMany({
      select: { id: true, name: true, description: true },
      orderBy: { id: "asc" },
    });
  },

  async findCategoryById(categoryId: number, db: DbClient = prisma) {
    return db.category.findUnique({
      where: { id: categoryId },
      select: { id: true, name: true },
    });
  },

  async findUserStatusById(userId: number, db: DbClient = prisma) {
    return db.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, isActive: true },
    });
  },

  async findPolicyValue(key: string, db: DbClient = prisma) {
    return db.policySetting.findUnique({
      where: { key },
      select: { value: true },
    });
  },

  async createItemWithDetails(
    tx: Prisma.TransactionClient,
    data: CreateItemRecordInput,
  ) {
    return tx.item.create({
      data: {
        ownerId: data.ownerId,
        categoryId: data.categoryId,
        title: data.title,
        description: data.description,
        replacementValueVnd: data.replacementValueVnd,
        status: "ACTIVE",
        photos: {
          create: data.photoUrls.map((url, index) => ({
            url,
            isBaseline: index === 0,
          })),
        },
        rateTiers: {
          create: {
            minDays: 1,
            maxDays: null,
            pricePerDayVnd: data.pricePerDayVnd,
          },
        },
        depositPolicy: {
          create: {
            percent: data.depositPercent,
          },
        },
        calendarDays: {
          createMany: {
            data: data.calendarDates.map((date) => ({
              date,
              kind: "FREE",
            })),
          },
        },
      },
      include: itemSummaryInclude,
    });
  },

  async listItemsByOwner(ownerId: number, db: DbClient = prisma) {
    return db.item.findMany({
      where: { ownerId },
      include: itemSummaryInclude,
      orderBy: { createdAt: "desc" },
    });
  },
};
