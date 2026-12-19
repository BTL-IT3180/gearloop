import type { ItemStatus, PrismaClient } from "@prisma/client";
import { toUtcDate } from "../../lib/validation/booking";
import {
  computeUtilizationMetrics,
  parseOwnerUtilizationQuery,
} from "../../lib/validation/owner-utilization";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { ownerUtilizationRepository } from "../repositories/owner-utilization.repository";
import type { ServiceActor } from "../utils/actor";
import { assertActiveActor } from "./active-account.service";

export type OwnerItemUtilizationRow = {
  itemId: number;
  title: string;
  status: ItemStatus;
  bookedDays: number;
  freeDays: number;
  blockedDays: number;
  utilizationPercent: number | null;
  utilizationLabel: string;
};

export type OwnerUtilizationAnalyticsResult = {
  range: { from: string; to: string };
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
  items: OwnerItemUtilizationRow[];
};

/**
 * E4-F11-T2 (#318 / US-017): Tổng hợp tỷ lệ sử dụng từng thiết bị của Owner từ CalendarDay.
 * - Chỉ OWNER đang hoạt động mới được truy cập; chỉ đọc tin thuộc sở hữu của chính Owner.
 * - Từ chối itemId của chủ khác bằng 404 ERR-USR-004 thay vì âm thầm bỏ qua.
 * - Tuyệt đối không trả dữ liệu người thuê (renterId, tên, email, bookingId).
 */
export async function getOwnerUtilizationAnalytics(
  actor: ServiceActor | null | undefined,
  rawQuery: URLSearchParams | Record<string, unknown>,
  options?: { db?: PrismaClient; todayUtc?: string },
): Promise<OwnerUtilizationAnalyticsResult> {
  const db = options?.db ?? prisma;
  const owner = await assertActiveActor(actor, db, "OWNER");
  const query = parseOwnerUtilizationQuery(rawQuery, options?.todayUtc);

  if (query.itemId !== undefined) {
    const owned = await ownerUtilizationRepository.findOwnerItemById(
      owner.id,
      query.itemId,
      db,
    );
    if (!owned) {
      throw new AppError("ERR-USR-004");
    }
  }

  const { items, totalItems } =
    await ownerUtilizationRepository.listOwnerItemsPage(
      {
        ownerId: owner.id,
        itemId: query.itemId,
        page: query.page,
        limit: query.limit,
      },
      db,
    );

  const grouped = await ownerUtilizationRepository.aggregateCalendarDaysByItem(
    {
      itemIds: items.map((item) => item.id),
      fromDate: toUtcDate(query.from),
      toDate: toUtcDate(query.to),
    },
    db,
  );

  const countsByItem = new Map<
    number,
    { bookedDays: number; freeDays: number; blockedDays: number }
  >();
  for (const row of grouped) {
    const current = countsByItem.get(row.itemId) ?? {
      bookedDays: 0,
      freeDays: 0,
      blockedDays: 0,
    };
    if (row.kind === "BOOKED") current.bookedDays += row.count;
    else if (row.kind === "FREE") current.freeDays += row.count;
    else if (row.kind === "BLOCKED") current.blockedDays += row.count;
    countsByItem.set(row.itemId, current);
  }

  const rows: OwnerItemUtilizationRow[] = items.map((item) => {
    const counts = countsByItem.get(item.id) ?? {
      bookedDays: 0,
      freeDays: 0,
      blockedDays: 0,
    };
    const metrics = computeUtilizationMetrics(counts);
    return {
      itemId: item.id,
      title: item.title,
      status: item.status,
      bookedDays: counts.bookedDays,
      freeDays: counts.freeDays,
      blockedDays: counts.blockedDays,
      utilizationPercent: metrics.utilizationPercent,
      utilizationLabel: metrics.utilizationLabel,
    };
  });

  return {
    range: { from: query.from, to: query.to },
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / query.limit),
    },
    items: rows,
  };
}
