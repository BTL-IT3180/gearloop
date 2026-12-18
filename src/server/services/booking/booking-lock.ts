import type { Prisma } from "@prisma/client";
import { AppError } from "../../errors";
import { bookingRepository } from "../../repositories/booking.repository";
import { rowLockRepository } from "../../repositories/row-lock.repository";

/**
 * Khóa theo thứ tự chuẩn khi tạo booking:
 * Rank 1 User([renter, owner] ASC) FOR SHARE -> Rank 2 Item FOR SHARE.
 */
export async function lockCreateBookingParticipants(
  tx: Prisma.TransactionClient,
  params: { itemId: number; renterId: number },
): Promise<void> {
  const itemMeta = await bookingRepository.findItemOwnerId(tx, params.itemId);
  if (!itemMeta) {
    throw new AppError("ERR-USR-004");
  }
  if (itemMeta.ownerId === params.renterId) {
    throw new AppError("ERR-USR-022");
  }

  const { users, item: lockedItem } =
    await rowLockRepository.lockBookingParticipantsAndItem(tx, {
      itemId: itemMeta.id,
      renterId: params.renterId,
      ownerId: itemMeta.ownerId,
    });
  const lockedRenter = users.find((user) => user.id === params.renterId);
  const lockedOwner = users.find((user) => user.id === itemMeta.ownerId);
  if (!lockedRenter) {
    throw new AppError("ERR-SYS-003");
  }
  if (!lockedRenter.isActive) {
    throw new AppError("ERR-USR-011");
  }
  if (
    !lockedOwner ||
    !lockedOwner.isActive ||
    !lockedItem ||
    lockedItem.status !== "ACTIVE"
  ) {
    throw new AppError("ERR-USR-004");
  }
}

/**
 * Khóa phạm vi User -> Item của một booking đang tồn tại trước khi duyệt/từ chối/hủy,
 * đồng thời xác nhận actor hiện tại chưa bị khóa trong DB.
 */
export async function lockBookingScopeForActor(
  tx: Prisma.TransactionClient,
  bookingId: number,
  actorId: number,
): Promise<void> {
  const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
  if (!scope) {
    throw new AppError("ERR-USR-004");
  }
  const { users } = await rowLockRepository.lockBookingParticipantsAndItem(
    tx,
    scope,
  );
  const lockedActor = users.find((user) => user.id === actorId);
  if (lockedActor && !lockedActor.isActive) {
    throw new AppError("ERR-USR-011");
  }
}
