import {
  Prisma,
  type BookingStatus,
  type ClaimStatus,
  type PrismaClient,
  type Role,
} from "@prisma/client";
import { summarizeDeposit, type DepositAmount } from "../../features/deposits/rules";
import { parseBookingId } from "../../lib/validation/booking";
import {
  parseCreateReviewInput,
  parseTargetUserId,
} from "../../lib/validation/review";
import { prisma } from "../db/client";
import { AppError, unauthorized } from "../errors";
import { bookingRepository } from "../repositories/booking.repository";
import {
  reviewRepository,
  type CreatedReviewRecord,
} from "../repositories/review.repository";
import { rowLockRepository } from "../repositories/row-lock.repository";
import type { ServiceActor } from "../utils/actor";
import { runTransactionWithRetry } from "../utils/transaction";
import { assertActiveAccount } from "./active-account.service";

export type CreatedReviewView = {
  id: number;
  bookingId: number;
  rating: number;
  comment: string | null;
  createdAt: string;
};

export type BookingReviewStatusView = {
  bookingId: number;
  canReview: boolean;
  hasReviewed: boolean;
  ineligibleReason: "ERR-USR-026" | null;
};

export type UserReviewSummaryView = {
  targetUserId: number;
  averageRating: number | null;
  reviewCount: number;
};

export type UserProfileReviewSummaryView = {
  user: {
    id: number;
    fullName: string;
    role: Role;
  };
  summary: UserReviewSummaryView;
};

const ELIGIBLE_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  "CLOSED",
  "RESOLVED",
]);

const UNRESOLVED_CLAIM_STATUSES: ReadonlySet<ClaimStatus> = new Set([
  "OPEN",
  "UNDER_REVIEW",
]);

/**
 * Điều kiện quyết toán cho đánh giá hai chiều (BR-015-02):
 * - Booking ở CLOSED hoặc RESOLVED.
 * - Không còn DamageClaim ở OPEN hoặc UNDER_REVIEW.
 * - Số dư cọc trên DepositLedger = SUM(DEPOSIT_HELD) - SUM(RELEASE + DEDUCT + VOID) = 0.
 */
export function isBookingEligibleForReview(context: {
  status: BookingStatus;
  claims: readonly { status: ClaimStatus }[];
  ledgerEntries: readonly DepositAmount[];
}): boolean {
  if (!ELIGIBLE_BOOKING_STATUSES.has(context.status)) {
    return false;
  }
  if (
    context.claims.some((claim) => UNRESOLVED_CLAIM_STATUSES.has(claim.status))
  ) {
    return false;
  }
  const { balanceVnd } = summarizeDeposit(context.ledgerEntries);
  return balanceVnd === 0;
}

function isUniqueReviewConflict(error: unknown): boolean {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return true;
  }
  if (error && typeof error === "object") {
    const candidate = error as { code?: unknown; meta?: { code?: unknown } };
    return (
      candidate.code === "P2002" ||
      candidate.code === "23505" ||
      candidate.meta?.code === "23505"
    );
  }
  return false;
}

/**
 * E4-F9-T2 (#312 / US-015): Gửi đánh giá hai chiều cho một lượt thuê đã quyết toán.
 * - authorId lấy trực tiếp từ phiên đã xác thực trong PostgreSQL; không tin dữ liệu client.
 * - targetId do máy chủ tự suy ra là bên đối diện của Booking (renterId <-> item.ownerId).
 * - Bắt lỗi trùng khóa duy nhất P2002/23505 (kể cả tương tranh) và trả 409 ERR-USR-027.
 */
export async function createBookingReview(
  actor: ServiceActor | null | undefined,
  rawBookingId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient },
): Promise<CreatedReviewView> {
  const db = options?.db ?? prisma;
  const reviewer = await assertActiveAccount(actor, db, "OWNER", "RENTER");
  const bookingId = parseBookingId(rawBookingId);
  const input = parseCreateReviewInput(rawInput);

  return runTransactionWithRetry(db, async (tx) => {
    const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
    if (!scope) {
      throw new AppError("ERR-USR-004");
    }

    if (reviewer.id !== scope.renterId && reviewer.id !== scope.ownerId) {
      throw new AppError("ERR-USR-008");
    }

    const targetId =
      reviewer.id === scope.renterId ? scope.ownerId : scope.renterId;
    if (targetId === reviewer.id) {
      throw new AppError("ERR-USR-008");
    }

    // Khóa FOR SHARE theo đúng thứ tự chuẩn (User -> Item -> Booking -> DamageClaim)
    // để chống đọc trạng thái quyết toán không nhất quán mà vẫn cho phép 2 bên đánh giá song song.
    const { users, booking } = await rowLockRepository.lockBookingHierarchy(
      tx,
      scope,
      "SHARE",
    );
    const lockedReviewer = users.find((user) => user.id === reviewer.id);
    if (!lockedReviewer) {
      throw unauthorized();
    }
    if (!lockedReviewer.isActive) {
      throw new AppError("ERR-USR-011");
    }
    if (lockedReviewer.role !== reviewer.role) {
      throw new AppError("ERR-USR-008");
    }
    if (!booking) {
      throw new AppError("ERR-USR-004");
    }

    const claims = await rowLockRepository.lockClaimsForBookings(
      tx,
      [bookingId],
      "SHARE",
    );
    const ledgerEntries = await reviewRepository.listBookingLedgerAmounts(
      tx,
      bookingId,
    );

    if (
      !isBookingEligibleForReview({
        status: booking.status,
        claims,
        ledgerEntries,
      })
    ) {
      throw new AppError("ERR-USR-026");
    }

    const existing = await reviewRepository.findReviewByBookingAndAuthor(tx, {
      bookingId,
      authorId: reviewer.id,
    });
    if (existing) {
      throw new AppError("ERR-USR-027");
    }

    let created: CreatedReviewRecord;
    try {
      created = await reviewRepository.createReview(tx, {
        bookingId,
        authorId: reviewer.id,
        targetId,
        rating: input.rating,
        comment: input.comment,
      });
    } catch (error) {
      if (isUniqueReviewConflict(error)) {
        throw new AppError("ERR-USR-027");
      }
      throw error;
    }

    await bookingRepository.createAuditLog(tx, {
      actorId: reviewer.id,
      action: "review.create",
      entity: "Review",
      entityId: String(created.id),
      detail: {
        bookingId,
        targetId,
        rating: created.rating,
        hasComment: created.comment !== null,
      },
    });

    return {
      id: created.id,
      bookingId: created.bookingId,
      rating: created.rating,
      comment: created.comment,
      createdAt: created.createdAt.toISOString(),
    };
  });
}

/**
 * E4-F9-T2 (#312 / US-015): Trả trạng thái gửi đánh giá của chính người gọi cho một lượt thuê.
 * Không lộ việc đối phương đã đánh giá hay chưa hoặc số sao đối phương chấm.
 */
export async function getBookingReviewStatus(
  actor: ServiceActor | null | undefined,
  rawBookingId: unknown,
  options?: { db?: PrismaClient },
): Promise<BookingReviewStatusView> {
  const db = options?.db ?? prisma;
  const reviewer = await assertActiveAccount(actor, db, "OWNER", "RENTER");
  const bookingId = parseBookingId(rawBookingId);

  const booking = await reviewRepository.findBookingReviewContext(db, bookingId);
  if (!booking) {
    throw new AppError("ERR-USR-004");
  }
  if (reviewer.id !== booking.renterId && reviewer.id !== booking.item.ownerId) {
    throw new AppError("ERR-USR-008");
  }

  const existing = await reviewRepository.findReviewByBookingAndAuthor(db, {
    bookingId,
    authorId: reviewer.id,
  });
  if (existing) {
    return {
      bookingId,
      canReview: false,
      hasReviewed: true,
      ineligibleReason: null,
    };
  }

  const eligible = isBookingEligibleForReview({
    status: booking.status,
    claims: booking.claims,
    ledgerEntries: booking.ledgerEntries,
  });

  return {
    bookingId,
    canReview: eligible,
    hasReviewed: false,
    ineligibleReason: eligible ? null : "ERR-USR-026",
  };
}

async function resolveAuthorizedTargetUser(
  actor: ServiceActor | null | undefined,
  rawTargetUserId: unknown,
  db: PrismaClient,
) {
  const viewer = await assertActiveAccount(
    actor,
    db,
    "ADMIN",
    "OWNER",
    "RENTER",
  );
  const targetUserId = parseTargetUserId(rawTargetUserId);

  const targetUser = await reviewRepository.findTargetUserProfile(
    db,
    targetUserId,
  );
  if (!targetUser) {
    throw new AppError("ERR-USR-004");
  }
  if (!targetUser.isActive && viewer.role !== "ADMIN") {
    throw new AppError("ERR-USR-004");
  }

  const canView =
    viewer.role === "ADMIN" ||
    viewer.id === targetUser.id ||
    (targetUser.role === "OWNER" &&
      (await reviewRepository.hasActiveListing(db, targetUser.id))) ||
    (await reviewRepository.hasSharedBookingRelationship(
      db,
      viewer.id,
      targetUser.id,
    ));

  if (!canView) {
    throw new AppError("ERR-USR-008");
  }

  return targetUser;
}

/**
 * E4-F9-T2 (#312 / US-015): Trả điểm trung bình và số lượt đánh giá tổng hợp cho hồ sơ người dùng.
 * - Kiểm tra quyền xem hồ sơ nghiêm ngặt phía máy chủ theo hợp đồng #311 §5.
 * - Tuyệt đối không trả danh tính người chấm, nội dung nhận xét hay chi tiết lượt thuê.
 */
export async function getUserReviewSummary(
  actor: ServiceActor | null | undefined,
  rawTargetUserId: unknown,
  options?: { db?: PrismaClient },
): Promise<UserReviewSummaryView> {
  const db = options?.db ?? prisma;
  const targetUser = await resolveAuthorizedTargetUser(
    actor,
    rawTargetUserId,
    db,
  );

  const aggregate = await reviewRepository.aggregateReviewsByTarget(
    db,
    targetUser.id,
  );

  return {
    targetUserId: targetUser.id,
    averageRating: aggregate.averageRating,
    reviewCount: aggregate.reviewCount,
  };
}

/**
 * E4-F9-T3 (#313 / US-015): Trả thông tin hồ sơ tối thiểu (tên, vai trò) cùng điểm đánh giá tổng hợp
 * cho trang hồ sơ `/users/[id]`, dùng cùng kiểm tra quyền với `getUserReviewSummary`.
 * Tuyệt đối không trả email, danh tính người chấm, nhận xét hay chi tiết lượt thuê.
 */
export async function getUserProfileReviewSummary(
  actor: ServiceActor | null | undefined,
  rawTargetUserId: unknown,
  options?: { db?: PrismaClient },
): Promise<UserProfileReviewSummaryView> {
  const db = options?.db ?? prisma;
  const targetUser = await resolveAuthorizedTargetUser(
    actor,
    rawTargetUserId,
    db,
  );
  const aggregate = await reviewRepository.aggregateReviewsByTarget(
    db,
    targetUser.id,
  );

  return {
    user: {
      id: targetUser.id,
      fullName: targetUser.fullName,
      role: targetUser.role,
    },
    summary: {
      targetUserId: targetUser.id,
      averageRating: aggregate.averageRating,
      reviewCount: aggregate.reviewCount,
    },
  };
}

/**
 * E4-F9-T3 (#313 / US-015): Lấy điểm tổng hợp của chủ thiết bị trên trang `/items/[id]`
 * cho người dùng đã đăng nhập có quyền xem hồ sơ chủ tin, không thay đổi hợp đồng `PublicItemDetail`.
 */
export async function getItemOwnerReviewSummary(
  actor: ServiceActor | null | undefined,
  itemId: number,
  options?: { db?: PrismaClient },
): Promise<UserReviewSummaryView | null> {
  const db = options?.db ?? prisma;
  const ownerId = await reviewRepository.findActiveItemOwnerId(db, itemId);
  if (ownerId === null) {
    return null;
  }
  return getUserReviewSummary(actor, ownerId, { db });
}
