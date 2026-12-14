import type { BookingStatus, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Q9 (chốt 30/11/2026): Các trạng thái lượt thuê đang hoạt động chặn thao tác khóa user.
 */
export const ACTIVE_BOOKING_STATUSES: readonly BookingStatus[] = [
  "DEPOSIT_HELD",
  "APPROVED",
  "PICKED_UP",
  "RETURN_PENDING",
];

const userListSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  createdAt: true,
  bookings: {
    where: {
      status: { in: [...ACTIVE_BOOKING_STATUSES] },
    },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    select: {
      id: true,
      status: true,
      startDate: true,
      endDate: true,
      item: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  },
  items: {
    select: {
      id: true,
      title: true,
      bookings: {
        where: {
          status: { in: [...ACTIVE_BOOKING_STATUSES] },
        },
        orderBy: [{ startDate: "asc" }, { id: "asc" }],
        select: {
          id: true,
          status: true,
          startDate: true,
          endDate: true,
        },
      },
    },
  },
} satisfies Prisma.UserSelect;

export type AdminUserListRecord = Prisma.UserGetPayload<{
  select: typeof userListSelect;
}>;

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

  async findUserById(id: number, db: DbClient = prisma) {
    return db.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  },

  async findUserWithActiveBookingsById(id: number, db: DbClient = prisma) {
    return db.user.findUnique({
      where: { id },
      select: userListSelect,
    });
  },

  async listUsersWithActiveBookings(
    db: DbClient = prisma,
  ): Promise<AdminUserListRecord[]> {
    return db.user.findMany({
      orderBy: [{ role: "asc" }, { id: "asc" }],
      select: userListSelect,
    });
  },

  async findActiveBookingsForUser(userId: number, db: DbClient = prisma) {
    return db.booking.findMany({
      where: {
        status: { in: [...ACTIVE_BOOKING_STATUSES] },
        OR: [{ renterId: userId }, { item: { ownerId: userId } }],
      },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      select: {
        id: true,
        status: true,
        startDate: true,
        endDate: true,
        renterId: true,
        item: {
          select: {
            id: true,
            title: true,
            ownerId: true,
          },
        },
      },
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
      actorId: number;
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
