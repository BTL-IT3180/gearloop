import {
  Prisma,
  type BookingStatus,
  type ClaimStatus,
  type ItemStatus,
  type Role,
} from "@prisma/client";

export type RowLockMode = "SHARE" | "NO_KEY_UPDATE";
export type BookingRowLockMode = RowLockMode | "UPDATE";

export type LockedUserRow = {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
};

export type LockedItemRow = {
  id: number;
  ownerId: number;
  title: string;
  status: ItemStatus;
};

export type LockedBookingRow = {
  id: number;
  itemId: number;
  renterId: number;
  status: BookingStatus;
  depositVnd: number;
  returnedAt: Date | null;
};

export type LockedClaimRow = {
  id: number;
  bookingId: number;
  status: ClaimStatus;
};

export type BookingLockScope = {
  bookingId: number;
  itemId: number;
  renterId: number;
  ownerId: number;
};

export type ClaimLockScope = BookingLockScope & {
  claimId: number;
};

/**
 * Chuẩn hóa tập ID tăng dần, loại trùng và loại giá trị không hợp lệ
 * để đảm bảo mọi câu lệnh SELECT ... FOR ... luôn khóa dòng theo thứ tự ID tăng dần.
 */
export function normalizeSortedIds(ids: readonly number[]): number[] {
  const unique = new Set<number>();
  for (const id of ids) {
    if (Number.isSafeInteger(id) && id > 0) {
      unique.add(id);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

/**
 * Thứ tự khóa dòng chuẩn toàn hệ thống (chống deadlock giữa kiểm duyệt, đặt thuê, giao nhận, khiếu nại và quyết toán):
 *   Rank 1: User (ORDER BY id ASC)
 *   Rank 2: Item (ORDER BY id ASC)
 *   Rank 3: Booking (ORDER BY id ASC)
 *   Rank 4: DamageClaim (ORDER BY id ASC)
 *   Rank 5: CalendarDay / DepositLedger / ConditionReport (ghi con sau khi đã giữ khóa cha)
 *
 * Dùng FOR NO KEY UPDATE (writer) và FOR SHARE (reader) để tương thích với khóa khóa ngoại FOR KEY SHARE.
 */
export const rowLockRepository = {
  async lockUsers(
    tx: Prisma.TransactionClient,
    userIds: readonly number[],
    mode: RowLockMode,
  ): Promise<LockedUserRow[]> {
    const sorted = normalizeSortedIds(userIds);
    if (sorted.length === 0) return [];

    if (mode === "NO_KEY_UPDATE") {
      return tx.$queryRaw<LockedUserRow[]>`
        SELECT id, email, "fullName", role, "isActive", "createdAt"
        FROM "User"
        WHERE id IN (${Prisma.join(sorted)})
        ORDER BY id ASC
        FOR NO KEY UPDATE
      `;
    }

    return tx.$queryRaw<LockedUserRow[]>`
      SELECT id, email, "fullName", role, "isActive", "createdAt"
      FROM "User"
      WHERE id IN (${Prisma.join(sorted)})
      ORDER BY id ASC
      FOR SHARE
    `;
  },

  async lockItems(
    tx: Prisma.TransactionClient,
    itemIds: readonly number[],
    mode: RowLockMode,
  ): Promise<LockedItemRow[]> {
    const sorted = normalizeSortedIds(itemIds);
    if (sorted.length === 0) return [];

    if (mode === "NO_KEY_UPDATE") {
      return tx.$queryRaw<LockedItemRow[]>`
        SELECT id, "ownerId", title, status
        FROM "Item"
        WHERE id IN (${Prisma.join(sorted)})
        ORDER BY id ASC
        FOR NO KEY UPDATE
      `;
    }

    return tx.$queryRaw<LockedItemRow[]>`
      SELECT id, "ownerId", title, status
      FROM "Item"
      WHERE id IN (${Prisma.join(sorted)})
      ORDER BY id ASC
      FOR SHARE
    `;
  },

  async lockItemsByOwnerId(
    tx: Prisma.TransactionClient,
    ownerId: number,
    mode: RowLockMode,
  ): Promise<{ id: number }[]> {
    if (mode === "NO_KEY_UPDATE") {
      return tx.$queryRaw<{ id: number }[]>`
        SELECT id
        FROM "Item"
        WHERE "ownerId" = ${ownerId}
        ORDER BY id ASC
        FOR NO KEY UPDATE
      `;
    }

    return tx.$queryRaw<{ id: number }[]>`
      SELECT id
      FROM "Item"
      WHERE "ownerId" = ${ownerId}
      ORDER BY id ASC
      FOR SHARE
    `;
  },

  async lockBookings(
    tx: Prisma.TransactionClient,
    bookingIds: readonly number[],
    mode: BookingRowLockMode,
  ): Promise<LockedBookingRow[]> {
    const sorted = normalizeSortedIds(bookingIds);
    if (sorted.length === 0) return [];

    if (mode === "UPDATE") {
      return tx.$queryRaw<LockedBookingRow[]>`
        SELECT id, "itemId", "renterId", status, "depositVnd", "returnedAt"
        FROM "Booking"
        WHERE id IN (${Prisma.join(sorted)})
        ORDER BY id ASC
        FOR UPDATE
      `;
    }

    if (mode === "NO_KEY_UPDATE") {
      return tx.$queryRaw<LockedBookingRow[]>`
        SELECT id, "itemId", "renterId", status, "depositVnd", "returnedAt"
        FROM "Booking"
        WHERE id IN (${Prisma.join(sorted)})
        ORDER BY id ASC
        FOR NO KEY UPDATE
      `;
    }

    return tx.$queryRaw<LockedBookingRow[]>`
      SELECT id, "itemId", "renterId", status, "depositVnd", "returnedAt"
      FROM "Booking"
      WHERE id IN (${Prisma.join(sorted)})
      ORDER BY id ASC
      FOR SHARE
    `;
  },

  async lockBookingsForUser(
    tx: Prisma.TransactionClient,
    userId: number,
    ownedItemIds: readonly number[],
    mode: RowLockMode,
  ): Promise<{ id: number }[]> {
    const sortedItems = normalizeSortedIds(ownedItemIds);

    if (sortedItems.length === 0) {
      if (mode === "NO_KEY_UPDATE") {
        return tx.$queryRaw<{ id: number }[]>`
          SELECT id
          FROM "Booking"
          WHERE "renterId" = ${userId}
          ORDER BY id ASC
          FOR NO KEY UPDATE
        `;
      }
      return tx.$queryRaw<{ id: number }[]>`
        SELECT id
        FROM "Booking"
        WHERE "renterId" = ${userId}
        ORDER BY id ASC
        FOR SHARE
      `;
    }

    if (mode === "NO_KEY_UPDATE") {
      return tx.$queryRaw<{ id: number }[]>`
        SELECT id
        FROM "Booking"
        WHERE "renterId" = ${userId} OR "itemId" IN (${Prisma.join(sortedItems)})
        ORDER BY id ASC
        FOR NO KEY UPDATE
      `;
    }

    return tx.$queryRaw<{ id: number }[]>`
      SELECT id
      FROM "Booking"
      WHERE "renterId" = ${userId} OR "itemId" IN (${Prisma.join(sortedItems)})
      ORDER BY id ASC
      FOR SHARE
    `;
  },

  async lockBookingsForItem(
    tx: Prisma.TransactionClient,
    itemId: number,
    mode: RowLockMode,
  ): Promise<{ id: number }[]> {
    if (mode === "NO_KEY_UPDATE") {
      return tx.$queryRaw<{ id: number }[]>`
        SELECT id
        FROM "Booking"
        WHERE "itemId" = ${itemId}
        ORDER BY id ASC
        FOR NO KEY UPDATE
      `;
    }

    return tx.$queryRaw<{ id: number }[]>`
      SELECT id
      FROM "Booking"
      WHERE "itemId" = ${itemId}
      ORDER BY id ASC
      FOR SHARE
    `;
  },

  async lockClaimsForBookings(
    tx: Prisma.TransactionClient,
    bookingIds: readonly number[],
    mode: RowLockMode,
  ): Promise<LockedClaimRow[]> {
    const sorted = normalizeSortedIds(bookingIds);
    if (sorted.length === 0) return [];

    if (mode === "NO_KEY_UPDATE") {
      return tx.$queryRaw<LockedClaimRow[]>`
        SELECT id, "bookingId", status
        FROM "DamageClaim"
        WHERE "bookingId" IN (${Prisma.join(sorted)})
        ORDER BY id ASC
        FOR NO KEY UPDATE
      `;
    }

    return tx.$queryRaw<LockedClaimRow[]>`
      SELECT id, "bookingId", status
      FROM "DamageClaim"
      WHERE "bookingId" IN (${Prisma.join(sorted)})
      ORDER BY id ASC
      FOR SHARE
    `;
  },

  async lockClaimsByIds(
    tx: Prisma.TransactionClient,
    claimIds: readonly number[],
    mode: RowLockMode,
  ): Promise<LockedClaimRow[]> {
    const sorted = normalizeSortedIds(claimIds);
    if (sorted.length === 0) return [];

    if (mode === "NO_KEY_UPDATE") {
      return tx.$queryRaw<LockedClaimRow[]>`
        SELECT id, "bookingId", status
        FROM "DamageClaim"
        WHERE id IN (${Prisma.join(sorted)})
        ORDER BY id ASC
        FOR NO KEY UPDATE
      `;
    }

    return tx.$queryRaw<LockedClaimRow[]>`
      SELECT id, "bookingId", status
      FROM "DamageClaim"
      WHERE id IN (${Prisma.join(sorted)})
      ORDER BY id ASC
      FOR SHARE
    `;
  },

  /**
   * Đọc khóa ngoại bất biến (itemId, renterId, ownerId) không giữ khóa
   * để xác định tập dòng cần khóa theo đúng thứ tự Rank 1 -> Rank 2 -> Rank 3.
   */
  async findBookingLockScope(
    tx: Prisma.TransactionClient,
    bookingId: number,
  ): Promise<BookingLockScope | null> {
    const record = await tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        itemId: true,
        renterId: true,
        item: { select: { ownerId: true } },
      },
    });
    if (!record) return null;
    return {
      bookingId: record.id,
      itemId: record.itemId,
      renterId: record.renterId,
      ownerId: record.item.ownerId,
    };
  },

  async findClaimLockScope(
    tx: Prisma.TransactionClient,
    claimId: number,
  ): Promise<ClaimLockScope | null> {
    const record = await tx.damageClaim.findUnique({
      where: { id: claimId },
      select: {
        id: true,
        bookingId: true,
        booking: {
          select: {
            itemId: true,
            renterId: true,
            item: { select: { ownerId: true } },
          },
        },
      },
    });
    if (!record) return null;
    return {
      claimId: record.id,
      bookingId: record.bookingId,
      itemId: record.booking.itemId,
      renterId: record.booking.renterId,
      ownerId: record.booking.item.ownerId,
    };
  },

  /**
   * Khóa Rank 1 (User: renter + owner tăng dần) -> Rank 2 (Item) bằng FOR SHARE.
   */
  async lockBookingParticipantsAndItem(
    tx: Prisma.TransactionClient,
    scope: Pick<BookingLockScope, "itemId" | "renterId" | "ownerId">,
  ): Promise<{ users: LockedUserRow[]; item: LockedItemRow | null }> {
    const users = await this.lockUsers(
      tx,
      [scope.renterId, scope.ownerId],
      "SHARE",
    );
    const [item = null] = await this.lockItems(tx, [scope.itemId], "SHARE");
    return { users, item };
  },

  /**
   * Khóa đầy đủ Rank 1 (User) -> Rank 2 (Item) -> Rank 3 (Booking).
   */
  async lockBookingHierarchy(
    tx: Prisma.TransactionClient,
    scope: BookingLockScope,
    bookingMode: BookingRowLockMode = "NO_KEY_UPDATE",
  ): Promise<{
    users: LockedUserRow[];
    item: LockedItemRow | null;
    booking: LockedBookingRow | null;
  }> {
    const { users, item } = await this.lockBookingParticipantsAndItem(tx, scope);
    const [booking = null] = await this.lockBookings(
      tx,
      [scope.bookingId],
      bookingMode,
    );
    return { users, item, booking };
  },
};
