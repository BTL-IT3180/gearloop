import { Prisma, type PrismaClient } from "@prisma/client";
import { summarizeDeposit } from "../../features/deposits/rules";
import { prisma } from "../db/client";
import { AppError, unauthorized } from "../errors";
import { requireRole } from "../middleware/requireRole";
import { bookingRepository } from "../repositories/booking.repository";
import {
  findDueDepositBookingForUpdate,
  listDepositBookings,
  listDueDepositBookings,
} from "../repositories/deposit-history.repository";
import { rowLockRepository } from "../repositories/row-lock.repository";
import { getClaimWindowHours, HOUR_MS } from "../utils/claim-window";
import { runTransactionWithRetry } from "../utils/transaction";
import { appendDepositEntry } from "./deposit-ledger.service";
import type { ServiceActor } from "./item.service";
import { emitNotifications } from "./notification.service";

type DepositSettlementOptions = {
  now?: Date;
  tx?: Prisma.TransactionClient;
  dbClient?: PrismaClient;
};

async function releaseDueDeposit(
  tx: Prisma.TransactionClient,
  bookingId: number,
  eligibility: Prisma.BookingWhereInput,
  claimWindowHours: number,
): Promise<boolean> {
  // Khóa theo thứ tự chuẩn: Rank 1 User -> Rank 2 Item -> Rank 3 Booking (FOR UPDATE)
  const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
  if (!scope) return false;
  await rowLockRepository.lockBookingParticipantsAndItem(tx, scope);

  const booking = await findDueDepositBookingForUpdate(tx, bookingId, eligibility);
  if (!booking || !booking.returnedAt) return false;

  const { heldVnd, balanceVnd } = summarizeDeposit(booking.ledgerEntries);
  if (heldVnd !== booking.depositVnd || balanceVnd !== heldVnd) {
    throw new AppError("ERR-SYS-001");
  }

  if (balanceVnd > 0) {
    await appendDepositEntry(tx, {
      bookingId,
      type: "RELEASE",
      amountVnd: balanceVnd,
      eventKey: `booking:${bookingId}:auto-release`,
      reason: "Hết hạn khiếu nại sau khi trả đồ",
      createdById: null,
    });
  }

  const transitioned = await bookingRepository.transitionBookingStatus(tx, {
    bookingId,
    fromStatus: "RETURNED",
    toStatus: "CLOSED",
  });
  if (transitioned !== 1) throw new AppError("ERR-SYS-001");

  await bookingRepository.createAuditLog(tx, {
    actorId: null,
    action: "ledger.auto_release",
    entity: "Booking",
    entityId: String(bookingId),
    detail: {
      fromStatus: "RETURNED",
      toStatus: "CLOSED",
      amountVnd: balanceVnd,
      dueAt: new Date(booking.returnedAt.getTime() + claimWindowHours * HOUR_MS).toISOString(),
    },
  });

  if (balanceVnd > 0) {
    await emitNotifications(tx, [booking.renterId, booking.item.ownerId].map((userId) => ({
      userId,
      code: "NTF-009",
      bookingId,
      itemId: booking.itemId,
    })));
  }
  return true;
}

export async function settleDueDeposits({
  now = new Date(),
  tx,
  dbClient = prisma,
}: DepositSettlementOptions = {}) {
  if (Number.isNaN(now.getTime())) throw new AppError("ERR-SYS-001");

  const db = tx ?? dbClient;
  const policy = await bookingRepository.findPolicyValue(db, "claim_window_hours");
  const claimWindowHours = getClaimWindowHours(policy?.value);
  const cutoff = new Date(now.getTime() - claimWindowHours * HOUR_MS);
  if (Number.isNaN(cutoff.getTime())) throw new AppError("ERR-SYS-001");

  const eligibility: Prisma.BookingWhereInput = {
    status: "RETURNED",
    returnedAt: { lte: cutoff },
    claims: { none: {} },
  };
  const due = await listDueDepositBookings(eligibility, db);
  let settledCount = 0;

  for (const { id } of due) {
    if (tx) {
      if (await releaseDueDeposit(tx, id, eligibility, claimWindowHours)) {
        settledCount += 1;
      }
    } else {
      const settled = await runTransactionWithRetry(
        dbClient,
        (transaction) =>
          releaseDueDeposit(transaction, id, eligibility, claimWindowHours),
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
      if (settled) settledCount += 1;
    }
  }

  return { examinedCount: due.length, settledCount };
}

export async function listUserDepositHistory(
  actor: ServiceActor | null | undefined,
  tx?: Prisma.TransactionClient,
  dbClient: PrismaClient = prisma,
) {
  if (!actor) throw unauthorized();
  requireRole({ user: { id: String(actor.id), role: actor.role } }, "OWNER", "RENTER");

  const scope = actor.role === "OWNER" ? { item: { ownerId: actor.id } } : { renterId: actor.id };
  const bookings = tx
    ? await listDepositBookings(scope, tx)
    : await dbClient.$transaction(
        (transaction) => listDepositBookings(scope, transaction),
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

  return bookings.map(({ id, item, status, ledgerEntries }) => ({
    bookingId: id,
    itemTitle: item.title,
    status,
    balanceVnd: summarizeDeposit(ledgerEntries).balanceVnd,
    entries: ledgerEntries,
  }));
}
