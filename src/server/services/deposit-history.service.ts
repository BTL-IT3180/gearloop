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

async function releaseDueDeposit(
  tx: Prisma.TransactionClient,
  bookingId: number,
  eligibility: Prisma.BookingWhereInput,
) {
  // Khóa theo thứ tự chuẩn: Rank 1 User -> Rank 2 Item -> Rank 3 Booking (FOR UPDATE)
  const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
  if (!scope) throw new AppError("ERR-SYS-002");
  await rowLockRepository.lockBookingParticipantsAndItem(tx, scope);

  const booking = await findDueDepositBookingForUpdate(tx, bookingId, eligibility);
  if (!booking) throw new AppError("ERR-SYS-002");

  const { heldVnd, balanceVnd } = summarizeDeposit(booking.ledgerEntries);
  // Only settle an intact hold. An incomplete or previously settled ledger needs separate handling.
  if (heldVnd !== booking.depositVnd || balanceVnd !== heldVnd) return;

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
    detail: { fromStatus: "RETURNED", toStatus: "CLOSED", amountVnd: balanceVnd },
  });

  if (balanceVnd > 0) {
    await emitNotifications(tx, [booking.renterId, booking.item.ownerId].map((userId) => ({
      userId,
      code: "NTF-009",
      bookingId,
      itemId: booking.itemId,
    })));
  }
}

export async function listUserDepositHistory(
  actor: ServiceActor | null | undefined,
  tx?: Prisma.TransactionClient,
  now = new Date(),
  dbClient: PrismaClient = prisma,
) {
  if (!actor) throw unauthorized();
  requireRole({ user: { id: String(actor.id), role: actor.role } }, "OWNER", "RENTER");

  const readDb = tx ?? dbClient;
  const scope = actor.role === "OWNER" ? { item: { ownerId: actor.id } } : { renterId: actor.id };
  const policy = await bookingRepository.findPolicyValue(readDb, "claim_window_hours");
  const claimWindowHours = getClaimWindowHours(policy?.value);
  const cutoff = new Date(now.getTime() - claimWindowHours * HOUR_MS);
  if (Number.isNaN(cutoff.getTime())) throw new AppError("ERR-SYS-001");

  const eligibility: Prisma.BookingWhereInput = {
    ...scope,
    status: "RETURNED",
    returnedAt: { lte: cutoff },
    claims: { none: {} },
  };
  const due = await listDueDepositBookings(eligibility, readDb);
  for (const { id } of due) {
    if (tx) {
      await releaseDueDeposit(tx, id, eligibility);
    } else {
      await runTransactionWithRetry(
        dbClient,
        (transaction) => releaseDueDeposit(transaction, id, eligibility),
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    }
  }

  const bookings = await listDepositBookings(scope, readDb);

  return bookings.map(({ id, item, ledgerEntries }) => ({
    bookingId: id,
    itemTitle: item.title,
    balanceVnd: summarizeDeposit(ledgerEntries).balanceVnd,
    entries: ledgerEntries,
  }));
}
