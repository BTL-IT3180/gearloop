import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export const voucherWalletSelect = {
  id: true,
  code: true,
  discountPercent: true,
  createdAt: true,
  redeemedAt: true,
  redeemedBookingId: true,
  sourceBooking: {
    select: {
      id: true,
      item: { select: { title: true } },
    },
  },
  redeemedBooking: {
    select: {
      id: true,
      status: true,
      voucherDiscountVnd: true,
      item: { select: { title: true } },
    },
  },
} satisfies Prisma.RentalVoucherSelect;

export type VoucherWalletRecord = Prisma.RentalVoucherGetPayload<{
  select: typeof voucherWalletSelect;
}>;

export const voucherRepository = {
  async listByRecipient(
    recipientId: number,
    db: DbClient = prisma,
  ): Promise<VoucherWalletRecord[]> {
    return db.rentalVoucher.findMany({
      where: { recipientId },
      select: voucherWalletSelect,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  },
};
