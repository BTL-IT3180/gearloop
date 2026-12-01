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

  async findPolicyValue(tx: Prisma.TransactionClient, key: string) {
    return tx.policySetting.findUnique({
      where: { key },
      select: { value: true },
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
      },
      select: { id: true },
    });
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

  async createDepositHold(
    tx: Prisma.TransactionClient,
    data: {
      bookingId: number;
      amountVnd: number;
      eventKey: string;
      reason: string;
      createdById: number;
    },
  ) {
    return tx.depositLedger.create({
      data: {
        bookingId: data.bookingId,
        type: "DEPOSIT_HELD",
        amountVnd: data.amountVnd,
        eventKey: data.eventKey,
        reason: data.reason,
        createdById: data.createdById,
      },
    });
  },

  async createDepositVoid(
    tx: Prisma.TransactionClient,
    data: {
      bookingId: number;
      amountVnd: number;
      eventKey: string;
      reason: string;
      createdById: number;
    },
  ) {
    return tx.depositLedger.create({
      data: {
        bookingId: data.bookingId,
        type: "VOID",
        amountVnd: data.amountVnd,
        eventKey: data.eventKey,
        reason: data.reason,
        createdById: data.createdById,
      },
    });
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
      actorId: number;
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
};
