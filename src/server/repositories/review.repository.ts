import type { BookingStatus, ClaimStatus, LedgerEntryType, Prisma, PrismaClient, Role } from "@prisma/client";

export type DbClient = PrismaClient | Prisma.TransactionClient;

export type BookingReviewContext = {
  id: number;
  status: BookingStatus;
  renterId: number;
  depositVnd: number;
  item: {
    id: number;
    ownerId: number;
  };
  claims: {
    id: number;
    status: ClaimStatus;
  }[];
  ledgerEntries: {
    type: LedgerEntryType;
    amountVnd: number;
  }[];
};

export type CreatedReviewRecord = {
  id: number;
  bookingId: number;
  rating: number;
  comment: string | null;
  createdAt: Date;
};

export type TargetUserProfileRecord = {
  id: number;
  fullName: string;
  role: Role;
  isActive: boolean;
};

export type ReviewAggregateRecord = {
  reviewCount: number;
  averageRating: number | null;
};

export const reviewRepository = {
  async findBookingReviewContext(
    db: DbClient,
    bookingId: number,
  ): Promise<BookingReviewContext | null> {
    return db.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        status: true,
        renterId: true,
        depositVnd: true,
        item: {
          select: {
            id: true,
            ownerId: true,
          },
        },
        claims: {
          select: {
            id: true,
            status: true,
          },
        },
        ledgerEntries: {
          select: {
            type: true,
            amountVnd: true,
          },
        },
      },
    });
  },

  async listBookingLedgerAmounts(
    db: DbClient,
    bookingId: number,
  ): Promise<{ type: LedgerEntryType; amountVnd: number }[]> {
    return db.depositLedger.findMany({
      where: { bookingId },
      select: {
        type: true,
        amountVnd: true,
      },
    });
  },

  async findReviewByBookingAndAuthor(
    db: DbClient,
    params: { bookingId: number; authorId: number },
  ): Promise<{ id: number } | null> {
    return db.review.findUnique({
      where: {
        bookingId_authorId: {
          bookingId: params.bookingId,
          authorId: params.authorId,
        },
      },
      select: { id: true },
    });
  },

  async createReview(
    tx: Prisma.TransactionClient,
    data: {
      bookingId: number;
      authorId: number;
      targetId: number;
      rating: number;
      comment: string | null;
    },
  ): Promise<CreatedReviewRecord> {
    return tx.review.create({
      data: {
        bookingId: data.bookingId,
        authorId: data.authorId,
        targetId: data.targetId,
        rating: data.rating,
        comment: data.comment,
      },
      select: {
        id: true,
        bookingId: true,
        rating: true,
        comment: true,
        createdAt: true,
      },
    });
  },

  async findTargetUserProfile(
    db: DbClient,
    userId: number,
  ): Promise<TargetUserProfileRecord | null> {
    return db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        role: true,
        isActive: true,
      },
    });
  },

  async hasActiveListing(
    db: DbClient,
    ownerId: number,
  ): Promise<boolean> {
    const activeItem = await db.item.findFirst({
      where: { ownerId, status: "ACTIVE" },
      select: { id: true },
    });
    return activeItem !== null;
  },

  async findActiveItemOwnerId(
    db: DbClient,
    itemId: number,
  ): Promise<number | null> {
    const item = await db.item.findFirst({
      where: { id: itemId, status: "ACTIVE" },
      select: { ownerId: true },
    });
    return item?.ownerId ?? null;
  },

  async hasSharedBookingRelationship(
    db: DbClient,
    userAId: number,
    userBId: number,
  ): Promise<boolean> {
    const booking = await db.booking.findFirst({
      where: {
        OR: [
          { renterId: userAId, item: { ownerId: userBId } },
          { renterId: userBId, item: { ownerId: userAId } },
        ],
      },
      select: { id: true },
    });
    return booking !== null;
  },

  async aggregateReviewsByTarget(
    db: DbClient,
    targetId: number,
  ): Promise<ReviewAggregateRecord> {
    const aggregate = await db.review.aggregate({
      where: { targetId },
      _count: { _all: true },
      _avg: { rating: true },
    });

    const reviewCount = aggregate._count._all;
    if (reviewCount === 0 || aggregate._avg.rating === null) {
      return { reviewCount: 0, averageRating: null };
    }

    return {
      reviewCount,
      averageRating: Math.round(aggregate._avg.rating * 10) / 10,
    };
  },
};
