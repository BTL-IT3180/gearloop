import type { ItemStatus, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { rowLockRepository } from "./row-lock.repository";

export type DbClient = PrismaClient | Prisma.TransactionClient;
export type PrismaTx = DbClient;

export type CreateItemRecordInput = {
  ownerId: number;
  categoryId: number;
  title: string;
  description: string;
  condition: string;
  replacementValueVnd: number;
  pricePerDayVnd: number;
  depositPercent: number;
  photoUrls: readonly string[];
  calendarDates: readonly Date[];
  pickupPointIds?: readonly number[];
};

export type ItemWithDetails = Prisma.ItemGetPayload<{
  include: {
    photos: true;
    rateTiers: true;
    depositPolicy: true;
    category: true;
  };
}>;

export interface UpdateItemRepoInput {
  title?: string;
  description?: string;
  condition?: string;
  replacementValueVnd?: number;
  depositPercent?: number;
  status?: ItemStatus;
  rateTiers?: Array<{
    minDays: number;
    maxDays?: number | null;
    pricePerDayVnd: number;
  }>;
  photos?: Array<{
    url: string;
    isBaseline?: boolean;
  }>;
  availabilityDates?: readonly Date[];
  blockedDates?: readonly Date[];
  pickupPointIds?: readonly number[];
}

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
  pickupPoints: {
    select: { pickupPointId: true },
    orderBy: { pickupPointId: "asc" as const },
  },
  calendarDays: {
    select: { date: true, kind: true },
    orderBy: { date: "asc" as const },
  },
  _count: { select: { calendarDays: true } },
};

export class ItemRepository {
  private getClient(tx?: PrismaTx): PrismaTx {
    return tx ?? prisma;
  }

  async listCategories(db: DbClient = prisma) {
    return db.category.findMany({
      select: { id: true, name: true, description: true },
      orderBy: { id: "asc" },
    });
  }

  async listActivePickupPoints(db: DbClient = prisma) {
    return db.pickupPoint.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        publicAddress: true,
        district: true,
        city: true,
      },
      orderBy: { id: "asc" },
    });
  }

  async findActivePickupPointsByIds(
    ids: readonly number[],
    db: DbClient = prisma,
  ) {
    if (ids.length === 0) return [];
    return db.pickupPoint.findMany({
      where: { id: { in: [...ids] }, status: "ACTIVE" },
      select: { id: true },
    });
  }

  async findCategoryById(categoryId: number, db: DbClient = prisma) {
    return db.category.findUnique({
      where: { id: categoryId },
      select: { id: true, name: true },
    });
  }

  async findUserStatusById(userId: number, db: DbClient = prisma) {
    return db.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, isActive: true },
    });
  }

  async findPolicyValue(key: string, db: DbClient = prisma) {
    return db.policySetting.findUnique({
      where: { key },
      select: { value: true },
    });
  }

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
        condition: data.condition,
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
        ...(data.pickupPointIds && data.pickupPointIds.length > 0
          ? {
              pickupPoints: {
                createMany: {
                  data: data.pickupPointIds.map((pickupPointId) => ({
                    pickupPointId,
                  })),
                },
              },
            }
          : {}),
      },
      include: itemSummaryInclude,
    });
  }

  async listItemsByOwner(ownerId: number, db: DbClient = prisma) {
    return db.item.findMany({
      where: { ownerId },
      include: itemSummaryInclude,
      orderBy: { createdAt: "desc" },
    });
  }

  async findById(id: number, tx?: PrismaTx): Promise<ItemWithDetails | null> {
    const client = this.getClient(tx);
    return client.item.findUnique({
      where: { id },
      include: {
        photos: true,
        rateTiers: {
          orderBy: { minDays: "asc" },
        },
        depositPolicy: true,
        category: true,
      },
    });
  }

  async findByOwnerId(ownerId: number, tx?: PrismaTx): Promise<ItemWithDetails[]> {
    const client = this.getClient(tx);
    return client.item.findMany({
      where: { ownerId },
      include: {
        photos: true,
        rateTiers: {
          orderBy: { minDays: "asc" },
        },
        depositPolicy: true,
        category: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /** Rank 1: khóa FOR SHARE dòng User của người thao tác, chặn Admin khóa tài khoản chen giữa. */
  async lockActorById(userId: number, tx: Prisma.TransactionClient) {
    const [locked = null] = await rowLockRepository.lockUsers(tx, [userId], "SHARE");
    return locked;
  }

  async lockItemById(itemId: number, tx: Prisma.TransactionClient) {
    const [locked = null] = await rowLockRepository.lockItems(
      tx,
      [itemId],
      "NO_KEY_UPDATE",
    );
    return locked;
  }

  async listBookingsForItem(
    itemId: number,
    tx?: PrismaTx,
  ) {
    const client = this.getClient(tx);
    if (tx) {
      await rowLockRepository.lockBookingsForItem(tx, itemId, "SHARE");
    }
    return client.booking.findMany({
      where: { itemId },
      orderBy: { id: "asc" },
      select: {
        id: true,
        status: true,
      },
    });
  }

  async update(id: number, data: UpdateItemRepoInput, tx?: PrismaTx): Promise<ItemWithDetails> {
    const client = this.getClient(tx);

    // Luôn ghi dòng Item (kể cả khi chỉ đổi bảng giá/ảnh): giao dịch đặt thuê Serializable đang chờ
    // khóa Item sẽ gặp 40001 và thử lại với giá mới, thay vì tính tiền từ snapshot cũ.
    const updateItemData: Prisma.ItemUpdateInput = { updatedAt: new Date() };
    if (data.title !== undefined) updateItemData.title = data.title;
    if (data.description !== undefined) updateItemData.description = data.description;
    if (data.condition !== undefined) updateItemData.condition = data.condition;
    if (data.replacementValueVnd !== undefined) {
      updateItemData.replacementValueVnd = data.replacementValueVnd;
    }
    if (data.status !== undefined) updateItemData.status = data.status;

    // Nếu có cập nhật rateTiers, thay thế danh sách rateTiers
    if (data.rateTiers !== undefined) {
      await client.rateTier.deleteMany({
        where: { itemId: id },
      });
      if (data.rateTiers.length > 0) {
        await client.rateTier.createMany({
          data: data.rateTiers.map((t) => ({
            itemId: id,
            minDays: t.minDays,
            maxDays: t.maxDays ?? null,
            pricePerDayVnd: t.pricePerDayVnd,
          })),
        });
      }
    }

    // Nếu có cập nhật photos, thay thế danh sách photos
    if (data.photos !== undefined) {
      await client.itemPhoto.deleteMany({
        where: { itemId: id },
      });
      if (data.photos.length > 0) {
        await client.itemPhoto.createMany({
          data: data.photos.map((p, index) => ({
            itemId: id,
            url: p.url,
            isBaseline: p.isBaseline ?? index === 0,
          })),
        });
      }
    }

    // Nếu có cập nhật mức cọc (%)
    if (data.depositPercent !== undefined) {
      await client.depositPolicy.upsert({
        where: { itemId: id },
        create: { itemId: id, percent: data.depositPercent },
        update: { percent: data.depositPercent },
      });
    }

    // Nếu có cập nhật điểm nhận đồ công khai
    if (data.pickupPointIds !== undefined) {
      await client.itemPickupPoint.deleteMany({
        where: { itemId: id },
      });
      if (data.pickupPointIds.length > 0) {
        await client.itemPickupPoint.createMany({
          data: data.pickupPointIds.map((pickupPointId) => ({
            itemId: id,
            pickupPointId,
          })),
        });
      }
    }

    // Nếu có cập nhật lịch cho thuê (FREE) hoặc lịch bảo trì (BLOCKED):
    // Tuyệt đối không được ghi đè ngày BOOKED; ngày chưa mở không bị tự động gắn BLOCKED.
    const availDates = data.availabilityDates ?? [];
    const blockDates = data.blockedDates ?? [];
    if (availDates.length > 0 || blockDates.length > 0) {
      const allTargetDates = [...availDates, ...blockDates];
      const existingDays = await client.calendarDay.findMany({
        where: { itemId: id, date: { in: allTargetDates } },
        select: { date: true, kind: true },
      });
      const existingByIso = new Map(
        existingDays.map((day) => [day.date.toISOString().slice(0, 10), day.kind]),
      );

      for (const target of allTargetDates) {
        const iso = target.toISOString().slice(0, 10);
        if (existingByIso.get(iso) === "BOOKED") {
          throw new AppError("ERR-USR-001");
        }
      }

      if (availDates.length > 0) {
        const toUnblock = availDates.filter(
          (d) => existingByIso.get(d.toISOString().slice(0, 10)) === "BLOCKED",
        );
        const toCreateFree = availDates.filter(
          (d) => !existingByIso.has(d.toISOString().slice(0, 10)),
        );
        if (toUnblock.length > 0) {
          await client.calendarDay.updateMany({
            where: { itemId: id, date: { in: toUnblock }, kind: "BLOCKED" },
            data: { kind: "FREE", bookingId: null },
          });
        }
        if (toCreateFree.length > 0) {
          await client.calendarDay.createMany({
            data: toCreateFree.map((date) => ({ itemId: id, date, kind: "FREE" })),
            skipDuplicates: true,
          });
        }
      }

      if (blockDates.length > 0) {
        const toBlockExisting = blockDates.filter(
          (d) => existingByIso.get(d.toISOString().slice(0, 10)) === "FREE",
        );
        const toCreateBlocked = blockDates.filter(
          (d) => !existingByIso.has(d.toISOString().slice(0, 10)),
        );
        if (toBlockExisting.length > 0) {
          await client.calendarDay.updateMany({
            where: { itemId: id, date: { in: toBlockExisting }, kind: "FREE" },
            data: { kind: "BLOCKED", bookingId: null },
          });
        }
        if (toCreateBlocked.length > 0) {
          await client.calendarDay.createMany({
            data: toCreateBlocked.map((date) => ({ itemId: id, date, kind: "BLOCKED" })),
            skipDuplicates: true,
          });
        }
      }
    }

    return client.item.update({
      where: { id },
      data: updateItemData,
      include: {
        photos: true,
        rateTiers: {
          orderBy: { minDays: "asc" },
        },
        depositPolicy: true,
        category: true,
      },
    });
  }
}

export const itemRepository = new ItemRepository();
