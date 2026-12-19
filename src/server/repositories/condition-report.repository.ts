import type { Prisma, PrismaClient, ReportPhase } from "@prisma/client";
import type { ParsedConditionReportEntry } from "../../lib/validation/condition-report";
import { prisma } from "../db/client";
import { HANDOVER_OTC_ISSUE_ACTION } from "../utils/handover-otc";

export type DbClient = PrismaClient | Prisma.TransactionClient;

export const bookingHandoverSelect = {
  id: true,
  itemId: true,
  renterId: true,
  startDate: true,
  endDate: true,
  status: true,
  totalVnd: true,
  depositVnd: true,
  pickupPointId: true,
  pickupPointName: true,
  pickupPointAddress: true,
  pickupPointArea: true,
  returnedAt: true,
  createdAt: true,
  item: {
    select: {
      id: true,
      title: true,
      ownerId: true,
      categoryId: true,
      owner: { select: { id: true, fullName: true } },
      category: {
        select: {
          id: true,
          name: true,
          checklistItems: {
            orderBy: { id: "asc" as const },
            select: {
              id: true,
              label: true,
              required: true,
            },
          },
        },
      },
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
      type: true,
      amountVnd: true,
      eventKey: true,
      reason: true,
    },
  },
  claims: {
    take: 1,
    orderBy: [{ resolvedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    select: {
      id: true,
      status: true,
      reason: true,
      amountRequestedVnd: true,
      amountAwardedVnd: true,
      resolvedAt: true,
    },
  },
  conditionReports: {
    orderBy: { createdAt: "asc" as const },
    select: {
      id: true,
      phase: true,
      note: true,
      createdAt: true,
      reporter: {
        select: {
          id: true,
          fullName: true,
        },
      },
      entries: {
        orderBy: { checklistItemId: "asc" as const },
        select: {
          id: true,
          checklistItemId: true,
          labelSnapshot: true,
          requiredSnapshot: true,
          state: true,
          note: true,
          photoUrl: true,
        },
      },
    },
  },
} satisfies Prisma.BookingSelect;

export type BookingHandoverRecord = Prisma.BookingGetPayload<{
  select: typeof bookingHandoverSelect;
}>;

export const conditionReportRepository = {
  findBookingForHandover(
    db: DbClient = prisma,
    bookingId: number,
  ): Promise<BookingHandoverRecord | null> {
    return db.booking.findUnique({
      where: { id: bookingId },
      select: bookingHandoverSelect,
    });
  },

  findHandoverAuditLogs(db: DbClient = prisma, bookingId: number) {
    return db.auditLog.findMany({
      where: {
        entity: "Booking",
        entityId: String(bookingId),
        action: {
          in: [HANDOVER_OTC_ISSUE_ACTION, "booking.pickup", "booking.return"],
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        action: true,
        detail: true,
        createdAt: true,
      },
    });
  },

  async hasHandoverNotification(
    tx: DbClient,
    params: {
      bookingId: number;
      userId: number;
      code: "NTF-007" | "NTF-008";
    },
  ): Promise<boolean> {
    const existing = await tx.notification.findFirst({
      where: {
        bookingId: params.bookingId,
        userId: params.userId,
        code: params.code,
      },
      select: { id: true },
    });
    return existing !== null;
  },

  createConditionReport(
    tx: Prisma.TransactionClient,
    data: {
      bookingId: number;
      phase: ReportPhase;
      reporterId: number;
      note: string | null;
      entries: readonly ParsedConditionReportEntry[];
    },
  ) {
    return tx.conditionReport.create({
      data: {
        bookingId: data.bookingId,
        phase: data.phase,
        reporterId: data.reporterId,
        note: data.note,
        entries: {
          create: data.entries.map((entry) => ({
            checklistItemId: entry.checklistItemId,
            labelSnapshot: entry.labelSnapshot,
            requiredSnapshot: entry.requiredSnapshot,
            state: entry.state,
            note: entry.note,
            photoUrl: entry.photoUrl,
          })),
        },
      },
      select: { id: true },
    });
  },
};
