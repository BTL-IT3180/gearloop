import type { BookingStatus, PrismaClient } from "@prisma/client";
import type { ServiceActor } from "../utils/actor";
import { prisma } from "../db/client";
import {
  voucherRepository,
  type VoucherWalletRecord,
} from "../repositories/voucher.repository";
import { assertActiveActor } from "./active-account.service";

export type VoucherWalletStatus = "AVAILABLE" | "IN_USE" | "USED";

export type VoucherWalletItem = {
  id: number;
  code: string;
  discountPercent: number;
  status: VoucherWalletStatus;
  createdAt: string;
  source: {
    bookingId: number;
    itemTitle: string;
  };
  redeemed: {
    bookingId: number;
    itemTitle: string;
    discountVnd: number;
    redeemedAt: string;
  } | null;
};

const IN_USE_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  "REQUESTED",
  "DEPOSIT_HELD",
  "APPROVED",
]);

const STATUS_SORT_ORDER: Record<VoucherWalletStatus, number> = {
  AVAILABLE: 0,
  IN_USE: 1,
  USED: 2,
};

export function deriveVoucherWalletStatus(
  record: Pick<VoucherWalletRecord, "redeemedBookingId" | "redeemedBooking">,
): VoucherWalletStatus {
  if (record.redeemedBookingId === null || !record.redeemedBooking) {
    return "AVAILABLE";
  }
  return IN_USE_BOOKING_STATUSES.has(record.redeemedBooking.status)
    ? "IN_USE"
    : "USED";
}

export async function listMyVouchers(
  actor: ServiceActor | null | undefined,
  options?: { db?: PrismaClient },
): Promise<VoucherWalletItem[]> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveActor(actor, db, "RENTER");
  const rows = await voucherRepository.listByRecipient(renter.id, db);

  const items: VoucherWalletItem[] = rows.map((row) => {
    const status = deriveVoucherWalletStatus(row);
    const redeemed =
      status === "AVAILABLE" || !row.redeemedBooking
        ? null
        : {
            bookingId: row.redeemedBooking.id,
            itemTitle: row.redeemedBooking.item.title,
            discountVnd: row.redeemedBooking.voucherDiscountVnd,
            redeemedAt: (row.redeemedAt ?? row.createdAt).toISOString(),
          };

    return {
      id: row.id,
      code: row.code,
      discountPercent: row.discountPercent,
      status,
      createdAt: row.createdAt.toISOString(),
      source: {
        bookingId: row.sourceBooking.id,
        itemTitle: row.sourceBooking.item.title,
      },
      redeemed,
    };
  });

  items.sort((a, b) => {
    const statusDiff = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
    if (statusDiff !== 0) return statusDiff;
    const timeDiff =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.id - b.id;
  });

  return items;
}
