import type { Prisma } from "@prisma/client";
import { prisma } from "../../src/server/db/client";
import { requireTestDatabaseUrl } from "./test-database";

type DepositBookingFixture = {
  bookingId: number;
  ownerId: number;
  renterId: number;
};

export async function withDepositBooking(
  run: (tx: Prisma.TransactionClient, fixture: DepositBookingFixture) => Promise<void>,
  options?: { depositVnd?: number },
) {
  requireTestDatabaseUrl();
  const rollback = new Error("Rollback deposit test fixture");
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.item.findFirstOrThrow({
        where: { owner: { email: "mai@gearloop.local" } },
        select: { id: true, ownerId: true },
      });
      const renter = await tx.user.findUniqueOrThrow({
        where: { email: "an@gearloop.local" },
        select: { id: true },
      });
      const booking = await tx.booking.create({
        data: {
          itemId: item.id,
          renterId: renter.id,
          startDate: new Date("2030-01-01"),
          endDate: new Date("2030-01-02"),
          totalVnd: 3_000,
          depositVnd: options?.depositVnd ?? 1_000,
        },
        select: { id: true },
      });
      await run(tx, { bookingId: booking.id, ownerId: item.ownerId, renterId: renter.id });
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}
