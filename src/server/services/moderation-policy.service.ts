import type {
  BookingStatus,
  ClaimStatus,
  ItemStatus,
  LedgerEntryType,
  Prisma,
} from "@prisma/client";
import { summarizeDeposit } from "../../features/deposits/rules";
import { AppError } from "../errors";
import { adminUserRepository } from "../repositories/admin-user.repository";
import {
  rowLockRepository,
  type LockedUserRow,
} from "../repositories/row-lock.repository";

/**
 * Q9 (E4-F2-T2 / #278 & E4-F2-T4 / #280):
 * Nguồn sự thật duy nhất tại tầng nghiệp vụ cho toàn bộ quy tắc chặn Q9:
 * - Khóa tài khoản (Admin hoặc luồng tự động theo ngưỡng vi phạm): Bảng (a) A1–A9
 * - Admin đình chỉ tin (ACTIVE -> SUSPENDED): Bảng (b) B1–B7
 * - Chủ thiết bị lưu trữ / sửa tin: Bảng (c) C1–C9
 */
export const IN_PROGRESS_BOOKING_STATUSES: readonly BookingStatus[] = [
  "DEPOSIT_HELD",
  "APPROVED",
  "PICKED_UP",
  "RETURN_PENDING",
];

export const UNRESOLVED_CLAIM_STATUSES: readonly ClaimStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
];

const IN_PROGRESS_STATUS_SET: ReadonlySet<BookingStatus> = new Set(
  IN_PROGRESS_BOOKING_STATUSES,
);

const UNRESOLVED_CLAIM_STATUS_SET: ReadonlySet<ClaimStatus> = new Set(
  UNRESOLVED_CLAIM_STATUSES,
);

export type ModerationBookingLedgerEntry = {
  type: LedgerEntryType;
  amountVnd: number;
};

export type ModerationBookingClaim = {
  id: number;
  status: ClaimStatus;
};

export type ModerationBookingFact = {
  id: number;
  status: BookingStatus;
  ledgerEntries: readonly ModerationBookingLedgerEntry[];
  claims: readonly ModerationBookingClaim[];
};

export function isInProgressBookingStatus(status: BookingStatus): boolean {
  return IN_PROGRESS_STATUS_SET.has(status);
}

export function hasUnresolvedClaim(
  claims: readonly Pick<ModerationBookingClaim, "status">[],
): boolean {
  return claims.some((claim) => UNRESOLVED_CLAIM_STATUS_SET.has(claim.status));
}

export function hasUnsettledDepositBalance(
  ledgerEntries: readonly ModerationBookingLedgerEntry[],
): boolean {
  return summarizeDeposit(ledgerEntries).balanceVnd > 0;
}

/**
 * Bảng (a) E4-F2-T2 (A1–A9):
 * Khóa tài khoản bị chặn (ERR-USR-024) khi user (vai Renter hoặc Owner) còn:
 * - Lượt thuê đang chạy: DEPOSIT_HELD, APPROVED, PICKED_UP, RETURN_PENDING (A1–A3), HOẶC
 * - Lượt thuê RETURNED (hoặc DISPUTED) còn số dư cọc HOLD chưa quyết toán > 0 (A4–A5), HOẶC
 * - Khiếu nại DamageClaim ở trạng thái OPEN hoặc UNDER_REVIEW (A6–A7).
 *
 * Đã quyết toán (CLOSED / RESOLVED với số dư cọc = 0 và không còn claim mở, hoặc CANCELLED): cho phép (A8–A9).
 */
export function isBookingBlockingUserLock(
  booking: ModerationBookingFact,
): boolean {
  if (isInProgressBookingStatus(booking.status)) {
    return true;
  }
  if (hasUnresolvedClaim(booking.claims)) {
    return true;
  }
  if (
    (booking.status === "RETURNED" || booking.status === "DISPUTED") &&
    hasUnsettledDepositBalance(booking.ledgerEntries)
  ) {
    return true;
  }
  return false;
}

/**
 * Bảng (b) E4-F2-T2 (B1–B7):
 * Admin đình chỉ tin (ACTIVE -> SUSPENDED) chỉ bị chặn (ERR-USR-024) khi tin còn
 * lượt thuê đang chạy (DEPOSIT_HELD, APPROVED, PICKED_UP, RETURN_PENDING).
 * Lượt thuê RETURNED (kể cả còn cọc HOLD hoặc claim OPEN/UNDER_REVIEW) KHÔNG chặn ẩn tin,
 * vì quyết toán cọc và khiếu nại vận hành theo Booking.
 */
export function isBookingBlockingAdminItemSuspend(
  booking: Pick<ModerationBookingFact, "status">,
): boolean {
  return isInProgressBookingStatus(booking.status);
}

/**
 * Bảng (c) E4-F2-T2 (C1–C7):
 * Chủ thiết bị lưu trữ tin (ACTIVE -> ARCHIVED) bị chặn (ERR-USR-020, BR-003-04)
 * khi tin còn lượt thuê đang chạy, bao gồm DEPOSIT_HELD (đồng bộ với Admin).
 */
export function isBookingBlockingOwnerItemArchive(
  booking: Pick<ModerationBookingFact, "status">,
): boolean {
  return isInProgressBookingStatus(booking.status);
}

export function filterBookingsBlockingUserLock<T extends ModerationBookingFact>(
  bookings: readonly T[],
): T[] {
  return bookings.filter((booking) => isBookingBlockingUserLock(booking));
}

export function filterBookingsBlockingAdminItemSuspend<
  T extends Pick<ModerationBookingFact, "status">,
>(bookings: readonly T[]): T[] {
  return bookings.filter((booking) =>
    isBookingBlockingAdminItemSuspend(booking),
  );
}

export function filterBookingsBlockingOwnerItemArchive<
  T extends Pick<ModerationBookingFact, "status">,
>(bookings: readonly T[]): T[] {
  return bookings.filter((booking) =>
    isBookingBlockingOwnerItemArchive(booking),
  );
}

export function assertUserCanBeLocked(
  bookings: readonly ModerationBookingFact[],
): void {
  if (filterBookingsBlockingUserLock(bookings).length > 0) {
    throw new AppError("ERR-USR-024");
  }
}

export function assertItemCanBeSuspendedByAdmin(
  bookings: readonly Pick<ModerationBookingFact, "status">[],
): void {
  if (filterBookingsBlockingAdminItemSuspend(bookings).length > 0) {
    throw new AppError("ERR-USR-024");
  }
}

export function assertItemCanBeArchivedByOwner(
  bookings: readonly Pick<ModerationBookingFact, "status">[],
): void {
  if (filterBookingsBlockingOwnerItemArchive(bookings).length > 0) {
    throw new AppError("ERR-USR-020");
  }
}

/**
 * Bảng (c) C8 / Mục 2.1 E4-F2-T2:
 * Tin đang bị Admin đình chỉ (SUSPENDED): Owner không được tự mở lại, sửa nội dung
 * hoặc chuyển sang ARCHIVED -> 409 ERR-USR-024.
 */
export function assertOwnerCanModifyItemStatus(currentStatus: ItemStatus): void {
  if (currentStatus === "SUSPENDED") {
    throw new AppError("ERR-USR-024");
  }
}

export type LockUserAccountInTxParams = {
  targetUserId: number;
  actorId: number | null;
  reason: string;
  auditDetailExtra?: Record<string, Prisma.InputJsonValue>;
};

/**
 * Hàm nghiệp vụ dùng chung trong cùng transaction PostgreSQL cho cả thao tác Admin khóa tài khoản
 * lẫn luồng tự động khóa tài khoản khi đủ ngưỡng vi phạm (nếu kích hoạt).
 *
 * Thứ tự khóa dòng chuẩn:
 *   1. User(targetUserId) FOR NO KEY UPDATE
 *   2. Item(ownerId = targetUserId, ORDER BY id ASC) FOR SHARE
 *   3. Booking(renterId = targetUserId OR itemId IN ownedItems, ORDER BY id ASC) FOR SHARE
 *   4. DamageClaim(bookingId IN lockedBookings, ORDER BY id ASC) FOR SHARE
 *
 * Hàm KHÔNG phát thông báo NTF-012 — caller chỉ phát NTF-012 SAU KHI transaction commit thành công.
 */
export async function executeProtectedUserLockInTx(
  tx: Prisma.TransactionClient,
  params: LockUserAccountInTxParams,
): Promise<LockedUserRow> {
  const [target] = await rowLockRepository.lockUsers(
    tx,
    [params.targetUserId],
    "NO_KEY_UPDATE",
  );
  if (!target) {
    throw new AppError("ERR-USR-004");
  }
  if (
    (params.actorId !== null && target.id === params.actorId) ||
    target.role === "ADMIN"
  ) {
    throw new AppError("ERR-USR-008");
  }
  if (!target.isActive) {
    throw new AppError("ERR-SYS-002");
  }

  const ownedItems = await rowLockRepository.lockItemsByOwnerId(
    tx,
    target.id,
    "SHARE",
  );
  const ownedItemIds = ownedItems.map((item) => item.id);
  const lockedBookings = await rowLockRepository.lockBookingsForUser(
    tx,
    target.id,
    ownedItemIds,
    "SHARE",
  );
  const lockedBookingIds = lockedBookings.map((booking) => booking.id);
  await rowLockRepository.lockClaimsForBookings(tx, lockedBookingIds, "SHARE");

  const bookings = await adminUserRepository.listBookingsForUsers(
    [target.id],
    tx,
  );
  assertUserCanBeLocked(bookings);

  const updated = await adminUserRepository.updateUserActiveState(tx, {
    userId: target.id,
    fromIsActive: true,
    toIsActive: false,
  });
  if (updated.count !== 1) {
    throw new AppError("ERR-SYS-002");
  }

  await adminUserRepository.createAuditLog(tx, {
    actorId: params.actorId,
    action: "user.lock",
    entityId: String(target.id),
    detail: {
      reason: params.reason,
      previousStatus: "ACTIVE",
      nextStatus: "LOCKED",
      targetEmail: target.email,
      targetRole: target.role,
      ...(params.auditDetailExtra ?? {}),
    },
  });

  return target;
}
