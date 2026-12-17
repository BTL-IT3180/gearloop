import type {
  BookingStatus,
  ClaimStatus,
  ItemStatus,
  LedgerEntryType,
  Prisma,
} from "@prisma/client";
import { summarizeDeposit } from "../../features/deposits/rules";
import { AppError, forbidden } from "../errors";
import {
  adminUserRepository,
  type UserBookingsQueryFilter,
} from "../repositories/admin-user.repository";
import type { ItemBookingsQueryFilter } from "../repositories/admin-item.repository";
import { bookingRepository } from "../repositories/booking.repository";
import {
  rowLockRepository,
  type LockedUserRow,
} from "../repositories/row-lock.repository";
import { getClaimWindowHours, HOUR_MS } from "../utils/claim-window";
import { emitNotification } from "./notification.service";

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

export const USER_LOCK_CANDIDATE_BOOKING_STATUSES: readonly BookingStatus[] = [
  ...IN_PROGRESS_BOOKING_STATUSES,
  "RETURNED",
  "DISPUTED",
];

export const USER_LOCK_BOOKINGS_QUERY_FILTER: UserBookingsQueryFilter = {
  statuses: USER_LOCK_CANDIDATE_BOOKING_STATUSES,
  claimStatuses: UNRESOLVED_CLAIM_STATUSES,
};

export const ITEM_MODERATION_BOOKINGS_QUERY_FILTER: ItemBookingsQueryFilter = {
  statuses: IN_PROGRESS_BOOKING_STATUSES,
};

const DEFAULT_CLAIM_WINDOW_HOURS = getClaimWindowHours(undefined);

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
  returnedAt?: Date | null;
  ledgerEntries: readonly ModerationBookingLedgerEntry[];
  claims: readonly ModerationBookingClaim[];
};

export type UserLockPolicyContext = {
  now?: Date;
  claimWindowHours?: number;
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

export function isReturnClaimWindowExpired(
  returnedAt: Date | null | undefined,
  context?: UserLockPolicyContext,
): boolean {
  if (!returnedAt) {
    return false;
  }
  const now = context?.now ?? new Date();
  const claimWindowHours =
    context?.claimWindowHours ?? DEFAULT_CLAIM_WINDOW_HOURS;
  return now.getTime() - returnedAt.getTime() >= claimWindowHours * HOUR_MS;
}

/**
 * Bảng (a) E4-F2-T2 (A1–A9):
 * Khóa tài khoản bị chặn (ERR-USR-024) khi user (vai Renter hoặc Owner) còn:
 * - Lượt thuê đang chạy: DEPOSIT_HELD, APPROVED, PICKED_UP, RETURN_PENDING (A1–A3), HOẶC
 * - Khiếu nại DamageClaim ở trạng thái OPEN hoặc UNDER_REVIEW (A6–A7), HOẶC
 * - Lượt thuê DISPUTED còn số dư cọc HOLD > 0, HOẶC
 * - Lượt thuê RETURNED còn số dư cọc HOLD > 0 và CHƯA quá hạn claim_window_hours (A4).
 *
 * Nếu RETURNED đã quá claim_window_hours và không có claim OPEN/UNDER_REVIEW thì không chặn khóa
 * (tránh kẹt vĩnh viễn khi chưa có người mở /deposits để tự hoàn cọc).
 * Đã quyết toán (CLOSED / RESOLVED với số dư cọc = 0 và không còn claim mở, hoặc CANCELLED): cho phép (A8–A9).
 */
export function isBookingBlockingUserLock(
  booking: ModerationBookingFact,
  context?: UserLockPolicyContext,
): boolean {
  if (isInProgressBookingStatus(booking.status)) {
    return true;
  }
  if (hasUnresolvedClaim(booking.claims)) {
    return true;
  }
  if (booking.status === "DISPUTED") {
    return hasUnsettledDepositBalance(booking.ledgerEntries);
  }
  if (booking.status === "RETURNED") {
    if (!hasUnsettledDepositBalance(booking.ledgerEntries)) {
      return false;
    }
    if (isReturnClaimWindowExpired(booking.returnedAt, context)) {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Bảng (b) E4-F2-T2 (B1–B7):
 * Admin đình chỉ tin (ACTIVE -> SUSPENDED) chỉ bị chặn (ERR-USR-020) khi tin còn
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
  context?: UserLockPolicyContext,
): T[] {
  return bookings.filter((booking) =>
    isBookingBlockingUserLock(booking, context),
  );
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
  context?: UserLockPolicyContext,
): void {
  if (filterBookingsBlockingUserLock(bookings, context).length > 0) {
    throw new AppError("ERR-USR-024");
  }
}

export function assertItemCanBeSuspendedByAdmin(
  bookings: readonly Pick<ModerationBookingFact, "status">[],
): void {
  if (filterBookingsBlockingAdminItemSuspend(bookings).length > 0) {
    throw new AppError("ERR-USR-020");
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
 * Bảng (c) C8 / AC-003-08 / E-R9:
 * Tin đang bị Admin đình chỉ (SUSPENDED): Owner không có quyền tự mở lại, sửa nội dung
 * hoặc chuyển sang ARCHIVED -> 403 ERR-USR-008.
 */
export function assertOwnerCanModifyItemStatus(currentStatus: ItemStatus): void {
  if (currentStatus === "SUSPENDED") {
    throw forbidden();
  }
}

export type LockUserAccountInTxParams = {
  targetUserId: number;
  actorId: number | null;
  reason: string;
  now?: Date;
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
 * Ghi User.isActive=false, đúng 1 AuditLog và thông báo NTF-012 nguyên tử trong cùng transaction:
 * transaction rollback thì không đổi dữ liệu nghiệp vụ và không phát thông báo.
 */
export async function executeProtectedUserLockInTx(
  tx: Prisma.TransactionClient,
  params: LockUserAccountInTxParams,
): Promise<{ target: LockedUserRow; claimWindowHours: number }> {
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

  const [bookings, policy] = await Promise.all([
    adminUserRepository.listBookingsForUsers(
      [target.id],
      tx,
      USER_LOCK_BOOKINGS_QUERY_FILTER,
    ),
    bookingRepository.findPolicyValue(tx, "claim_window_hours"),
  ]);
  const claimWindowHours = getClaimWindowHours(policy?.value);
  assertUserCanBeLocked(bookings, {
    now: params.now ?? new Date(),
    claimWindowHours,
  });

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

  await emitNotification(tx, {
    userId: target.id,
    code: "NTF-012",
  });

  return { target, claimWindowHours };
}
