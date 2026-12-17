import type { Prisma } from "@prisma/client";
import { prisma } from "../db/client";

export function listDueDepositBookings(
  where: Prisma.BookingWhereInput,
  tx: Prisma.TransactionClient = prisma,
) {
  return tx.booking.findMany({
    where,
    orderBy: { id: "asc" },
    select: { id: true },
  });
}

export async function findDueDepositBookingForUpdate(
  tx: Prisma.TransactionClient,
  bookingId: number,
  eligibility: Prisma.BookingWhereInput,
) {
  // Lock the parent against other settlements and inserts referencing this booking.
  // Check eligibility in a new statement after any competing transaction commits.
  const [locked] = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM "Booking" WHERE id = ${bookingId} AND status = 'RETURNED'
    FOR UPDATE
  `;
  if (!locked) return null;

  return tx.booking.findFirst({
    where: { id: bookingId, ...eligibility },
    select: {
      id: true,
      renterId: true,
      itemId: true,
      depositVnd: true,
      returnedAt: true,
      item: { select: { ownerId: true } },
      ledgerEntries: { select: { type: true, amountVnd: true } },
    },
  });
}

export function listDepositBookings(
  where: Prisma.BookingWhereInput,
  tx: Prisma.TransactionClient = prisma,
) {
  return tx.booking.findMany({
    where,
    orderBy: { id: "desc" },
    select: {
      id: true,
      status: true,
      item: { select: { title: true } },
      ledgerEntries: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, type: true, amountVnd: true, reason: true, createdAt: true },
      },
    },
  });
}
