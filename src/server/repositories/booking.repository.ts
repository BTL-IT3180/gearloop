import type { BookingStatus, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

export type DbClient = PrismaClient | Prisma.TransactionClient;

export const bookingDetailInclude = {
  item: {
    select: {
      id: true,
      title: true,
      ownerId: true,
      status: true,
      owner: { select: { id: true, fullName: true } },
      category: { select: { id: true, name: true } },
    },
  },
  renter: {
    select: {
      id: true,
      fullName: true,
    },
  },
  ledgerEntries: {
    select: {
      id: true,
      type: true,
      amountVnd: true,
      eventKey: true,
      reason: true,
      createdAt: true,
    },
    orderBy: { id: "asc" as const },
  },
  appliedVoucher: {
    select: {
      code: true,
      discountPercent: true,
    },
  },
  voucherIssued: {
    select: {
      code: true,
      discountPercent: true,
      redeemedBookingId: true,
    },
  },
} satisfies Prisma.BookingInclude;

export type BookingDetailRecord = Prisma.BookingGetPayload<{
  include: typeof bookingDetailInclude;
}>;

export const bookingRepository = {
  async findUserById(userId: number, db: DbClient = prisma) {
    return db.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, isActive: true, fullName: true },
    });
  },

  async findItemOwnerId(tx: Prisma.TransactionClient, itemId: number) {
    return tx.item.findUnique({
      where: { id: itemId },
      select: { id: true, ownerId: true },
    });
  },

  async findItemForBooking(tx: Prisma.TransactionClient, itemId: number) {
    return tx.item.findUnique({
      where: { id: itemId },
      select: {
        id: true,
        ownerId: true,
        title: true,
        status: true,
        replacementValueVnd: true,
        owner: { select: { id: true, isActive: true, fullName: true } },
        rateTiers: {
          select: {
            id: true,
            minDays: true,
            maxDays: true,
            pricePerDayVnd: true,
          },
          orderBy: { minDays: "asc" },
        },
        depositPolicy: { select: { id: true, percent: true } },
      },
    });
  },

  async findPolicyValue(tx: DbClient, key: string) {
    return tx.policySetting.findUnique({
      where: { key },
      select: { value: true },
    });
  },

  async findActiveItemPickupPoint(
    tx: Prisma.TransactionClient,
    itemId: number,
    pickupPointId: number,
  ) {
    const link = await tx.itemPickupPoint.findFirst({
      where: {
        itemId,
        pickupPointId,
        pickupPoint: { status: "ACTIVE" },
      },
      select: {
        pickupPoint: {
          select: {
            id: true,
            name: true,
            publicAddress: true,
            district: true,
            city: true,
          },
        },
      },
    });
    return link?.pickupPoint ?? null;
  },

  async countActiveItemPickupPoints(
    tx: Prisma.TransactionClient,
    itemId: number,
  ): Promise<number> {
    return tx.itemPickupPoint.count({
      where: { itemId, pickupPoint: { status: "ACTIVE" } },
    });
  },

  async createBooking(
    tx: Prisma.TransactionClient,
    data: {
      itemId: number;
      renterId: number;
      startDate: Date;
      endDate: Date;
      totalVnd: number;
      depositVnd: number;
      voucherDiscountVnd: number;
      appliedVoucherId: number | null;
      pickupPointId?: number | null;
      pickupPointName?: string | null;
      pickupPointAddress?: string | null;
      pickupPointArea?: string | null;
    },
  ) {
    return tx.booking.create({
      data: {
        itemId: data.itemId,
        renterId: data.renterId,
        startDate: data.startDate,
        endDate: data.endDate,
        status: "REQUESTED",
        totalVnd: data.totalVnd,
        depositVnd: data.depositVnd,
        voucherDiscountVnd: data.voucherDiscountVnd,
        appliedVoucherId: data.appliedVoucherId,
        pickupPointId: data.pickupPointId ?? null,
        pickupPointName: data.pickupPointName ?? null,
        pickupPointAddress: data.pickupPointAddress ?? null,
        pickupPointArea: data.pickupPointArea ?? null,
      },
      select: { id: true },
    });
  },

  async findNextAvailableVoucher(
    tx: Prisma.TransactionClient,
    recipientId: number,
  ) {
    return tx.rentalVoucher.findFirst({
      where: { recipientId, redeemedBookingId: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, code: true, discountPercent: true },
    });
  },

  async findVoucherByIdForRecipient(
    tx: Prisma.TransactionClient,
    params: { voucherId: number; recipientId: number },
  ) {
    return tx.rentalVoucher.findFirst({
      where: {
        id: params.voucherId,
        recipientId: params.recipientId,
      },
      select: {
        id: true,
        code: true,
        recipientId: true,
        discountPercent: true,
        redeemedBookingId: true,
      },
    });
  },

  async redeemVoucher(
    tx: Prisma.TransactionClient,
    params: { voucherId: number; bookingId: number; redeemedAt: Date },
  ): Promise<number> {
    const result = await tx.rentalVoucher.updateMany({
      where: { id: params.voucherId, redeemedBookingId: null },
      data: {
        redeemedBookingId: params.bookingId,
        redeemedAt: params.redeemedAt,
      },
    });
    return result.count;
  },

  async releaseVoucherForBooking(
    tx: Prisma.TransactionClient,
    bookingId: number,
  ): Promise<number> {
    const result = await tx.rentalVoucher.updateMany({
      where: { redeemedBookingId: bookingId },
      data: { redeemedBookingId: null, redeemedAt: null },
    });
    return result.count;
  },

  async setRentalRefundPolicy(
    tx: Prisma.TransactionClient,
    params: { bookingId: number; amountVnd: number },
  ) {
    return tx.booking.update({
      where: { id: params.bookingId },
      data: { rentalRefundPolicyVnd: params.amountVnd },
    });
  },

  async issueRentalVoucher(
    tx: Prisma.TransactionClient,
    params: {
      code: string;
      recipientId: number;
      sourceBookingId: number;
      discountPercent: number;
    },
  ) {
    return tx.rentalVoucher.create({ data: params });
  },

  async reserveFreeCalendarDays(
    tx: Prisma.TransactionClient,
    params: {
      itemId: number;
      bookingId: number;
      startDate: Date;
      endDate: Date;
    },
  ): Promise<number> {
    const result = await tx.calendarDay.updateMany({
      where: {
        itemId: params.itemId,
        date: { gte: params.startDate, lte: params.endDate },
        kind: "FREE",
        bookingId: null,
      },
      data: {
        kind: "BOOKED",
        bookingId: params.bookingId,
      },
    });
    return result.count;
  },

  async findCalendarDaysInRange(
    tx: Prisma.TransactionClient,
    params: {
      itemId: number;
      startDate: Date;
      endDate: Date;
    },
  ) {
    return tx.calendarDay.findMany({
      where: {
        itemId: params.itemId,
        date: { gte: params.startDate, lte: params.endDate },
      },
      select: {
        date: true,
        kind: true,
        bookingId: true,
      },
    });
  },

  async countReservedCalendarDays(
    tx: Prisma.TransactionClient,
    params: { itemId: number; bookingId: number },
  ): Promise<number> {
    return tx.calendarDay.count({
      where: {
        itemId: params.itemId,
        bookingId: params.bookingId,
        kind: "BOOKED",
      },
    });
  },

  async releaseBookingCalendarDays(
    tx: Prisma.TransactionClient,
    params: { itemId: number; bookingId: number },
  ): Promise<number> {
    const result = await tx.calendarDay.updateMany({
      where: {
        itemId: params.itemId,
        bookingId: params.bookingId,
        kind: "BOOKED",
      },
      data: {
        kind: "FREE",
        bookingId: null,
      },
    });
    return result.count;
  },

  async transitionBookingStatus(
    tx: Prisma.TransactionClient,
    params: {
      bookingId: number;
      fromStatus: BookingStatus;
      toStatus: BookingStatus;
    },
  ): Promise<number> {
    const result = await tx.booking.updateMany({
      where: {
        id: params.bookingId,
        status: params.fromStatus,
      },
      data: {
        status: params.toStatus,
      },
    });
    return result.count;
  },

  async transitionBookingStatusFromAny(
    tx: Prisma.TransactionClient,
    params: {
      bookingId: number;
      fromStatuses: readonly BookingStatus[];
      toStatus: BookingStatus;
    },
  ): Promise<number> {
    const result = await tx.booking.updateMany({
      where: {
        id: params.bookingId,
        status: { in: [...params.fromStatuses] },
      },
      data: {
        status: params.toStatus,
      },
    });
    return result.count;
  },

  async createAuditLog(
    tx: Prisma.TransactionClient,
    data: {
      actorId: number | null;
      action: string;
      entity: string;
      entityId: string;
      detail: Prisma.InputJsonValue;
    },
  ) {
    return tx.auditLog.create({
      data: {
        actorId: data.actorId,
        action: data.action,
        entity: data.entity,
        entityId: data.entityId,
        detail: data.detail,
      },
    });
  },

  async findBookingForDecision(
    tx: Prisma.TransactionClient,
    bookingId: number,
  ) {
    return tx.booking.findUnique({
      where: { id: bookingId },
      include: {
        item: { select: { id: true, ownerId: true, title: true } },
        renter: { select: { id: true, fullName: true } },
        ledgerEntries: { select: { type: true, amountVnd: true } },
      },
    });
  },

  async findBookingById(
    db: DbClient,
    bookingId: number,
  ): Promise<BookingDetailRecord | null> {
    return db.booking.findUnique({
      where: { id: bookingId },
      include: bookingDetailInclude,
    });
  },

  async listBookingsByRenter(
    renterId: number,
    db: DbClient = prisma,
  ): Promise<BookingDetailRecord[]> {
    return db.booking.findMany({
      where: { renterId },
      include: bookingDetailInclude,
      orderBy: { createdAt: "desc" },
    });
  },

  async listBookingsByOwner(
    ownerId: number,
    db: DbClient = prisma,
  ): Promise<BookingDetailRecord[]> {
    return db.booking.findMany({
      where: { item: { ownerId } },
      include: bookingDetailInclude,
      orderBy: { createdAt: "desc" },
    });
  },

  async listOwnerCancellationStrikesSince(
    tx: Prisma.TransactionClient,
    params: { ownerId: number; since: Date },
  ) {
    return tx.auditLog.findMany({
      where: {
        action: "owner.cancellation_strike",
        entity: "User",
        entityId: String(params.ownerId),
        createdAt: { gt: params.since },
      },
      select: {
        id: true,
        createdAt: true,
        detail: true,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  },
};
