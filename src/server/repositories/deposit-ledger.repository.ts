import type { BookingStatus, Prisma } from "@prisma/client";

export type DepositEntryInput = Pick<
  Prisma.DepositLedgerUncheckedCreateInput,
  "bookingId" | "type" | "amountVnd" | "eventKey" | "reason" | "createdById"
>;

export async function lockDepositBooking(tx: Prisma.TransactionClient, bookingId: number) {
  const [booking] = await tx.$queryRaw<{ depositVnd: number; status: BookingStatus }[]>`
    SELECT "depositVnd", status
    FROM "Booking"
    WHERE id = ${bookingId}
    FOR NO KEY UPDATE
  `;
  return booking;
}

export function listLedgerAmounts(tx: Prisma.TransactionClient, bookingId: number) {
  return tx.depositLedger.findMany({
    where: { bookingId },
    select: { amountVnd: true, type: true, eventKey: true },
  });
}

export function insertDepositEntry(tx: Prisma.TransactionClient, entry: DepositEntryInput) {
  return tx.depositLedger.create({ data: entry });
}
