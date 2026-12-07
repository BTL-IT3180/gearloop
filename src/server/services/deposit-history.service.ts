import type { Prisma } from "@prisma/client";
import { summarizeDeposit } from "../../features/deposits/rules";
import { unauthorized } from "../errors";
import { requireRole } from "../middleware/requireRole";
import { listDepositBookings } from "../repositories/deposit-history.repository";
import type { ServiceActor } from "./item.service";

export async function listUserDepositHistory(
  actor: ServiceActor | null | undefined,
  tx?: Prisma.TransactionClient,
) {
  if (!actor) throw unauthorized();
  requireRole({ user: { id: String(actor.id), role: actor.role } }, "OWNER", "RENTER");

  const scope = actor.role === "OWNER" ? { item: { ownerId: actor.id } } : { renterId: actor.id };
  const bookings = await listDepositBookings(scope, tx);

  return bookings.map(({ id, item, ledgerEntries }) => ({
    bookingId: id,
    itemTitle: item.title,
    balanceVnd: summarizeDeposit(ledgerEntries).balanceVnd,
    entries: ledgerEntries,
  }));
}
