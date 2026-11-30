import type { Prisma } from "@prisma/client";
import { prisma } from "../db/client";

export function listDepositBookings(
  where: Prisma.BookingWhereInput,
  tx: Prisma.TransactionClient = prisma,
) {
  return tx.booking.findMany({
    where,
    orderBy: { id: "desc" },
    select: {
      id: true,
      item: { select: { title: true } },
      ledgerEntries: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, type: true, amountVnd: true, createdAt: true },
      },
    },
  });
}
