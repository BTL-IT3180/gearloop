import type { PrismaClient } from "@prisma/client";
import type { ItemSearchQuery } from "../../lib/validation/item-search";
import { AppError } from "../errors";
import {
  findPublicCategories,
  findPublicItemById,
  findPublicItems,
  type PublicCategoryRow,
  type PublicItemCardRow,
} from "../repositories/public-item-repository";

export type PublicItemCard = {
  id: number;
  title: string;
  category: { id: number; name: string };
  coverPhotoUrl: string | null;
  dailyPriceVnd: number | null;
  depositPercent: number | null;
  ownerName: string;
};

export type PublicItemListResult = {
  items: PublicItemCard[];
  total: number;
  page: number;
  pageSize: number;
};

export type PublicRateTier = {
  id: number;
  minDays: number;
  maxDays: number | null;
  pricePerDayVnd: number;
};

export type PublicAvailabilityWindow = { from: string; to: string };

export type PublicPickupPoint = {
  id: number;
  name: string;
  publicAddress: string;
  area: string;
  note: string | null;
};

export type PublicItemDetail = {
  id: number;
  title: string;
  description: string | null;
  condition: string | null;
  category: { id: number; name: string };
  replacementValueVnd: number;
  owner: { fullName: string };
  photos: { id: number; url: string }[];
  rateTiers: PublicRateTier[];
  dailyPriceVnd: number | null;
  deposit: { percent: number; amountVnd: number } | null;
  availabilityWindows: PublicAvailabilityWindow[];
  pickupPoints: PublicPickupPoint[];
};

// Một ngày UTC đúng 24 giờ (múi UTC không có giờ mùa hè), dùng để nhận diện ngày liền kề.
const DAY_MS = 24 * 60 * 60 * 1000;

const toCard = (row: PublicItemCardRow): PublicItemCard => {
  // Ảnh bìa là ảnh có id nhỏ nhất; giá ngày thấp nhất trong các khung giá.
  const minPrice = row.rateTiers.reduce(
    (min, tier) => Math.min(min, tier.pricePerDayVnd),
    Number.POSITIVE_INFINITY,
  );
  return {
    id: row.id,
    title: row.title,
    category: { id: row.category.id, name: row.category.name },
    // Ảnh bìa quyết theo id nhỏ nhất (AC-004-01), không theo thứ tự row vì row có thể không sắp sẵn.
    coverPhotoUrl: row.photos.reduce((best, photo) => (photo.id < best.id ? photo : best), row.photos[0])?.url ?? null,
    dailyPriceVnd: Number.isFinite(minPrice) ? minPrice : null,
    depositPercent: row.depositPolicy?.percent ?? null,
    ownerName: row.owner.fullName,
  };
};

// Gộp các ngày FREE liên tiếp (cách nhau đúng 1 ngày UTC) thành các khung from–to.
const groupFreeDays = (days: Date[]): PublicAvailabilityWindow[] => {
  const windows: PublicAvailabilityWindow[] = [];
  let current: PublicAvailabilityWindow | null = null;
  let previous: Date | null = null;
  for (const day of days) {
    // Mỗi ngày đổi sang chuỗi YYYY-MM-DD theo UTC, cùng định dạng với ngày gửi lên bộ lọc.
    const isoDay = day.toISOString().slice(0, 10);
    if (current !== null && previous !== null && day.getTime() - previous.getTime() === DAY_MS) {
      current.to = isoDay;
    } else {
      current = { from: isoDay, to: isoDay };
      windows.push(current);
    }
    previous = day;
  }
  return windows;
};

export async function searchPublicItems(query: ItemSearchQuery): Promise<PublicItemListResult> {
  const { items, total } = await findPublicItems({ ...query });
  return { items: items.map(toCard), total, page: query.page, pageSize: query.pageSize };
}

export async function getPublicItemDetail(
  id: number,
  db?: PrismaClient,
): Promise<PublicItemDetail> {
  const row = await findPublicItemById(id, db);
  // Một lỗi duy nhất cho thiếu tin, tin đã ẩn/đình chỉ và chủ bị khóa: không tiết lộ lý do.
  if (!row || row.owner.isActive === false) throw new AppError("ERR-USR-004");

  const minPrice = row.rateTiers.reduce(
    (min, tier) => Math.min(min, tier.pricePerDayVnd),
    Number.POSITIVE_INFINITY,
  );
  const deposit = row.depositPolicy
    ? {
        percent: row.depositPolicy.percent,
        amountVnd: Math.round((row.replacementValueVnd * row.depositPolicy.percent) / 100),
      }
    : null;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    condition: row.condition ?? null,
    category: { id: row.category.id, name: row.category.name },
    replacementValueVnd: row.replacementValueVnd,
    owner: { fullName: row.owner.fullName },
    photos: row.photos.map((photo) => ({ id: photo.id, url: photo.url })),
    rateTiers: row.rateTiers.map((tier) => ({
      id: tier.id,
      minDays: tier.minDays,
      maxDays: tier.maxDays,
      pricePerDayVnd: tier.pricePerDayVnd,
    })),
    dailyPriceVnd: Number.isFinite(minPrice) ? minPrice : null,
    deposit,
    availabilityWindows: groupFreeDays(row.calendarDays.map((day) => day.date)),
    pickupPoints: (row.pickupPoints ?? []).map(({ pickupPoint }) => ({
      id: pickupPoint.id,
      name: pickupPoint.name,
      publicAddress: pickupPoint.publicAddress,
      area: `${pickupPoint.district}, ${pickupPoint.city}`,
      note: pickupPoint.note,
    })),
  };
}

export async function listPublicCategories(): Promise<PublicCategoryRow[]> {
  return findPublicCategories();
}