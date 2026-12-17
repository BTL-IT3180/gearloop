import type {
  BookingStatus,
  ClaimStatus,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

const userRecordSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const userBookingRecordSelect = {
  id: true,
  itemId: true,
  renterId: true,
  startDate: true,
  endDate: true,
  status: true,
  depositVnd: true,
  returnedAt: true,
  item: {
    select: {
      id: true,
      title: true,
      ownerId: true,
    },
  },
  ledgerEntries: {
    select: {
      type: true,
      amountVnd: true,
    },
    orderBy: { id: "asc" as const },
  },
  claims: {
    select: {
      id: true,
      status: true,
    },
    orderBy: { id: "asc" as const },
  },
} satisfies Prisma.BookingSelect;

export type AdminUserRecord = Prisma.UserGetPayload<{
  select: typeof userRecordSelect;
}>;

export type AdminUserBookingRecord = Prisma.BookingGetPayload<{
  select: typeof userBookingRecordSelect;
}>;

export type UserBookingsQueryFilter = {
  statuses?: readonly BookingStatus[];
  claimStatuses?: readonly ClaimStatus[];
};

export const adminUserRepository = {
  async findActorById(id: number, db: DbClient = prisma) {
    return db.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        isActive: true,
      },
    });
  },

  async findUserById(
    id: number,
    db: DbClient = prisma,
  ): Promise<AdminUserRecord | null> {
    return db.user.findUnique({
      where: { id },
      select: userRecordSelect,
    });
  },

  async listUsers(db: DbClient = prisma): Promise<AdminUserRecord[]> {
    return db.user.findMany({
      orderBy: [{ role: "asc" }, { id: "asc" }],
      select: userRecordSelect,
    });
  },

  async listBookingsForUsers(
    userIds: readonly number[],
    db: DbClient = prisma,
    filter?: UserBookingsQueryFilter,
  ): Promise<AdminUserBookingRecord[]> {
    if (userIds.length === 0) {
      return [];
    }
    const ids = [...userIds];
    const conditionClauses: Prisma.BookingWhereInput[] = [];
    if (filter?.statuses && filter.statuses.length > 0) {
      conditionClauses.push({ status: { in: [...filter.statuses] } });
    }
    if (filter?.claimStatuses && filter.claimStatuses.length > 0) {
      conditionClauses.push({
        claims: { some: { status: { in: [...filter.claimStatuses] } } },
      });
    }

    return db.booking.findMany({
      where: {
        AND: [
          { OR: [{ renterId: { in: ids } }, { item: { ownerId: { in: ids } } }] },
          ...(conditionClauses.length > 0 ? [{ OR: conditionClauses }] : []),
        ],
      },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      select: userBookingRecordSelect,
    });
  },

  async updateUserActiveState(
    tx: Prisma.TransactionClient,
    params: {
      userId: number;
      fromIsActive: boolean;
      toIsActive: boolean;
    },
  ) {
    return tx.user.updateMany({
      where: {
        id: params.userId,
        isActive: params.fromIsActive,
      },
      data: {
        isActive: params.toIsActive,
      },
    });
  },

  async createAuditLog(
    tx: Prisma.TransactionClient,
    data: {
      actorId: number | null;
      action: "user.lock" | "user.unlock";
      entityId: string;
      detail: Prisma.InputJsonValue;
    },
  ) {
    return tx.auditLog.create({
      data: {
        actorId: data.actorId,
        action: data.action,
        entity: "User",
        entityId: data.entityId,
        detail: data.detail,
      },
    });
  },

  async listLatestUserModerationAudits(
    userIds: readonly number[],
    db: DbClient = prisma,
  ) {
    if (userIds.length === 0) {
      return [];
    }
    return db.auditLog.findMany({
      where: {
        entity: "User",
        action: { in: ["user.lock", "user.unlock"] },
        entityId: { in: userIds.map(String) },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        actorId: true,
        action: true,
        entityId: true,
        detail: true,
        createdAt: true,
        actor: {
          select: {
            fullName: true,
          },
        },
      },
    });
  },
};
