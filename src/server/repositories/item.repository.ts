import type { Prisma, PrismaClient, ItemStatus } from "@prisma/client";
import { prisma } from "../db/client";

export type PrismaTx = Prisma.TransactionClient | PrismaClient;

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
  description?: string | null;
  replacementValueVnd?: number;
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
}

export class ItemRepository {
  private getClient(tx?: PrismaTx): PrismaTx {
    return tx ?? prisma;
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

  async countActiveBookings(itemId: number, tx?: PrismaTx): Promise<number> {
    const client = this.getClient(tx);
    // Booking đang hoạt động: APPROVED (CONFIRMED), PICKED_UP, RETURN_PENDING
    return client.booking.count({
      where: {
        itemId,
        status: {
          in: ["APPROVED", "PICKED_UP", "RETURN_PENDING"],
        },
      },
    });
  }

  async update(id: number, data: UpdateItemRepoInput, tx?: PrismaTx): Promise<ItemWithDetails> {
    const client = this.getClient(tx);

    const updateItemData: Prisma.ItemUpdateInput = {};
    if (data.title !== undefined) updateItemData.title = data.title;
    if (data.description !== undefined) updateItemData.description = data.description;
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
          data: data.photos.map((p) => ({
            itemId: id,
            url: p.url,
            isBaseline: p.isBaseline ?? false,
          })),
        });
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
