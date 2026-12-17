import { readFileSync } from "node:fs";
import path from "node:path";
import { Prisma, type BookingStatus, type PrismaClient } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/server/db/client";
import { AppError, ForbiddenError } from "../src/server/errors";
import { adminItemRepository } from "../src/server/repositories/admin-item.repository";
import { adminUserRepository } from "../src/server/repositories/admin-user.repository";
import { bookingRepository } from "../src/server/repositories/booking.repository";
import { notificationRepository } from "../src/server/repositories/notification.repository";
import {
  normalizeSortedIds,
  rowLockRepository,
} from "../src/server/repositories/row-lock.repository";
import {
  restoreItemListing,
  suspendItemListing,
} from "../src/server/services/admin-item.service";
import {
  lockUserAccount,
  unlockUserAccount,
} from "../src/server/services/admin-user.service";
import {
  assertItemCanBeArchivedByOwner,
  assertItemCanBeSuspendedByAdmin,
  assertOwnerCanModifyItemStatus,
  assertUserCanBeLocked,
  isBookingBlockingAdminItemSuspend,
  isBookingBlockingOwnerItemArchive,
  isBookingBlockingUserLock,
  ITEM_MODERATION_BOOKINGS_QUERY_FILTER,
  USER_LOCK_BOOKINGS_QUERY_FILTER,
  type ModerationBookingFact,
} from "../src/server/services/moderation-policy.service";
import { HOUR_MS } from "../src/server/utils/claim-window";
import {
  DEFAULT_TRANSACTION_MAX_WAIT_MS,
  DEFAULT_TRANSACTION_TIMEOUT_MS,
  isConcurrencyConflict,
  runTransactionWithRetry,
} from "../src/server/utils/transaction";

const dummyAuditLog = {
  id: 1,
  actorId: 1,
  action: "user.lock",
  entity: "User",
  entityId: "6",
  detail: null,
  createdAt: new Date("2026-12-17T00:00:00.000Z"),
};

function makeBooking(
  overrides: Partial<ModerationBookingFact> = {},
): ModerationBookingFact {
  return {
    id: 1,
    status: "CLOSED",
    returnedAt: null,
    ledgerEntries: [],
    claims: [],
    ...overrides,
  };
}

describe("Q9 moderation policy service — T2 matrix (E4-F2-T4 #280)", () => {
  describe("Bảng (a) — Khóa tài khoản (A1–A9)", () => {
    it.each(["DEPOSIT_HELD", "APPROVED", "PICKED_UP", "RETURN_PENDING"] as const)(
      "chặn khóa (ERR-USR-024) khi có booking đang chạy %s (A1–A3)",
      (status: BookingStatus) => {
        const booking = makeBooking({ status });
        expect(isBookingBlockingUserLock(booking)).toBe(true);
        expect(() => assertUserCanBeLocked([booking])).toThrowError(AppError);
        try {
          assertUserCanBeLocked([booking]);
        } catch (error) {
          expect(error).toMatchObject({ code: "ERR-USR-024", status: 409 });
        }
      },
    );

    it("chặn khóa (ERR-USR-024) khi RETURNED còn cọc DEPOSIT_HELD trong hạn claim_window_hours (A4)", () => {
      const returnedAt = new Date("2026-12-16T00:00:00.000Z");
      const withinWindow = new Date(returnedAt.getTime() + 48 * HOUR_MS - 1);
      const booking = makeBooking({
        status: "RETURNED",
        returnedAt,
        ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000_000 }],
      });
      expect(
        isBookingBlockingUserLock(booking, {
          now: withinWindow,
          claimWindowHours: 48,
        }),
      ).toBe(true);
      expect(() =>
        assertUserCanBeLocked([booking], {
          now: withinWindow,
          claimWindowHours: 48,
        }),
      ).toThrow(expect.objectContaining({ code: "ERR-USR-024", status: 409 }));
    });

    it("KHÔNG chặn khóa khi RETURNED đã quá hạn claim_window_hours (>= 48h) và không có claim đang mở (tránh kẹt vĩnh viễn)", () => {
      const returnedAt = new Date("2026-12-16T00:00:00.000Z");
      const atDeadline = new Date(returnedAt.getTime() + 48 * HOUR_MS);
      const booking = makeBooking({
        status: "RETURNED",
        returnedAt,
        ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000_000 }],
        claims: [],
      });
      expect(
        isBookingBlockingUserLock(booking, {
          now: atDeadline,
          claimWindowHours: 48,
        }),
      ).toBe(false);
      expect(() =>
        assertUserCanBeLocked([booking], {
          now: atDeadline,
          claimWindowHours: 48,
        }),
      ).not.toThrow();
    });

    it.each(["OPEN", "UNDER_REVIEW"] as const)(
      "vẫn chặn khóa (ERR-USR-024) khi RETURNED có DamageClaim %s kể cả đã quá hạn 48h (A6/A7)",
      (claimStatus) => {
        const returnedAt = new Date("2026-12-10T00:00:00.000Z");
        const afterWindow = new Date(returnedAt.getTime() + 96 * HOUR_MS);
        const booking = makeBooking({
          status: "RETURNED",
          returnedAt,
          ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000_000 }],
          claims: [{ id: 10, status: claimStatus }],
        });
        expect(
          isBookingBlockingUserLock(booking, {
            now: afterWindow,
            claimWindowHours: 48,
          }),
        ).toBe(true);
        expect(() =>
          assertUserCanBeLocked([booking], {
            now: afterWindow,
            claimWindowHours: 48,
          }),
        ).toThrow(
          expect.objectContaining({ code: "ERR-USR-024", status: 409 }),
        );
      },
    );

    it("chặn khóa (ERR-USR-024) khi có DamageClaim OPEN/UNDER_REVIEW kể cả không còn dòng cọc dương", () => {
      const booking = makeBooking({
        status: "RETURNED",
        ledgerEntries: [],
        claims: [{ id: 11, status: "OPEN" }],
      });
      expect(isBookingBlockingUserLock(booking)).toBe(true);
    });

    it.each(["CLOSED", "RESOLVED", "CANCELLED"] as const)(
      "cho phép khóa khi booking đã quyết toán ở %s và số dư cọc = 0 (A8/A9)",
      (status: BookingStatus) => {
        const booking = makeBooking({
          status,
          ledgerEntries: [
            { type: "DEPOSIT_HELD", amountVnd: 1_000_000 },
            { type: "DEDUCT", amountVnd: 300_000 },
            { type: "RELEASE", amountVnd: 700_000 },
          ],
          claims:
            status === "RESOLVED"
              ? [{ id: 12, status: "RESOLVED" }]
              : [],
        });
        expect(isBookingBlockingUserLock(booking)).toBe(false);
        expect(() => assertUserCanBeLocked([booking])).not.toThrow();
      },
    );

    it("cho phép khóa khi không có lượt thuê nào (A9)", () => {
      expect(() => assertUserCanBeLocked([])).not.toThrow();
    });
  });

  describe("Bảng (b) — Admin đình chỉ tin (B1–B7)", () => {
    it.each(["DEPOSIT_HELD", "APPROVED", "PICKED_UP", "RETURN_PENDING"] as const)(
      "chặn đình chỉ tin với ERR-USR-020 khi còn booking đang chạy %s (B1–B3)",
      (status: BookingStatus) => {
        const booking = makeBooking({ status });
        expect(isBookingBlockingAdminItemSuspend(booking)).toBe(true);
        expect(() => assertItemCanBeSuspendedByAdmin([booking])).toThrow(
          expect.objectContaining({ code: "ERR-USR-020", status: 409 }),
        );
      },
    );

    it("cho phép Admin đình chỉ tin khi RETURNED còn cọc HOLD và/hoặc claim OPEN/UNDER_REVIEW (B4–B6)", () => {
      const returnedHoldOnly = makeBooking({
        status: "RETURNED",
        ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000_000 }],
      });
      const returnedOpenClaim = makeBooking({
        status: "RETURNED",
        ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000_000 }],
        claims: [{ id: 1, status: "OPEN" }],
      });
      const returnedUnderReview = makeBooking({
        status: "RETURNED",
        ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000_000 }],
        claims: [{ id: 2, status: "UNDER_REVIEW" }],
      });

      for (const booking of [
        returnedHoldOnly,
        returnedOpenClaim,
        returnedUnderReview,
      ]) {
        expect(isBookingBlockingAdminItemSuspend(booking)).toBe(false);
        expect(() => assertItemCanBeSuspendedByAdmin([booking])).not.toThrow();
      }
    });
  });

  describe("Bảng (c) — Chủ đồ lưu trữ / sửa tin (C1–C9)", () => {
    it.each(["DEPOSIT_HELD", "APPROVED", "PICKED_UP", "RETURN_PENDING"] as const)(
      "chặn chủ đồ lưu trữ tin với ERR-USR-020 khi còn booking %s (C1–C3)",
      (status: BookingStatus) => {
        const booking = makeBooking({ status });
        expect(isBookingBlockingOwnerItemArchive(booking)).toBe(true);
        expect(() => assertItemCanBeArchivedByOwner([booking])).toThrow(
          expect.objectContaining({ code: "ERR-USR-020", status: 409 }),
        );
      },
    );

    it.each(["RETURNED", "CLOSED", "RESOLVED", "CANCELLED"] as const)(
      "cho phép chủ đồ lưu trữ tin khi booking ở %s (C4–C7)",
      (status: BookingStatus) => {
        const booking = makeBooking({
          status,
          ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 500_000 }],
          claims: [{ id: 3, status: "UNDER_REVIEW" }],
        });
        expect(isBookingBlockingOwnerItemArchive(booking)).toBe(false);
        expect(() => assertItemCanBeArchivedByOwner([booking])).not.toThrow();
      },
    );

    it("chặn chủ đồ mở lại/sửa/lưu trữ tin SUSPENDED với 403 ERR-USR-008 (C8 / AC-003-08)", () => {
      expect(() => assertOwnerCanModifyItemStatus("SUSPENDED")).toThrowError(
        ForbiddenError,
      );
      expect(() => assertOwnerCanModifyItemStatus("SUSPENDED")).toThrow(
        expect.objectContaining({ code: "ERR-USR-008", status: 403 }),
      );
      expect(() => assertOwnerCanModifyItemStatus("ACTIVE")).not.toThrow();
      expect(() => assertOwnerCanModifyItemStatus("ARCHIVED")).not.toThrow();
    });
  });
});

describe("Repository purity — không còn quy tắc Q9 hardcode trong admin-user & admin-item repository", () => {
  it("admin-user.repository.ts và admin-item.repository.ts không hardcode hằng/trạng thái Q9 và item repo không nạp ledger/claim thừa", () => {
    const repoDir = path.resolve(__dirname, "../src/server/repositories");
    const userRepoSrc = readFileSync(
      path.join(repoDir, "admin-user.repository.ts"),
      "utf8",
    );
    const itemRepoSrc = readFileSync(
      path.join(repoDir, "admin-item.repository.ts"),
      "utf8",
    );

    const forbiddenPatterns = [
      "ACTIVE_BOOKING_STATUSES",
      "DEPOSIT_HELD",
      "PICKED_UP",
      "RETURN_PENDING",
      "UNDER_REVIEW",
      "ERR-USR-024",
      "ERR-USR-020",
      "Q9",
    ];

    for (const pattern of forbiddenPatterns) {
      expect(userRepoSrc).not.toContain(pattern);
      expect(itemRepoSrc).not.toContain(pattern);
    }

    expect(itemRepoSrc).not.toContain("ledgerEntries");
    expect(itemRepoSrc).not.toContain("claims");
  });
});

describe("Row lock ordering, atomic notification, Q10 and retry helper", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizeSortedIds loại trùng, lọc số dương hợp lệ và sắp xếp ID tăng dần", () => {
    expect(normalizeSortedIds([9, 2, 5, 2, -1, 0, Number.NaN, 1])).toEqual([
      1, 2, 5, 9,
    ]);
  });

  it("runTransactionWithRetry nhận diện 40001/40P01/P2034/P2028, truyền maxWait/timeout, và không retry AppError", async () => {
    expect(isConcurrencyConflict({ code: "40001" })).toBe(true);
    expect(isConcurrencyConflict({ code: "40P01" })).toBe(true);
    expect(isConcurrencyConflict({ code: "P2028" })).toBe(true);
    expect(isConcurrencyConflict({ meta: { code: "40P01" } })).toBe(true);
    expect(
      isConcurrencyConflict(
        new Prisma.PrismaClientKnownRequestError("conflict", {
          code: "P2034",
          clientVersion: "6.16.0",
        }),
      ),
    ).toBe(true);
    expect(
      isConcurrencyConflict(
        new Prisma.PrismaClientKnownRequestError("transaction expired", {
          code: "P2028",
          clientVersion: "6.16.0",
        }),
      ),
    ).toBe(true);
    expect(
      isConcurrencyConflict(
        new Prisma.PrismaClientKnownRequestError("raw serialization failure", {
          code: "P2010",
          clientVersion: "6.16.0",
          meta: {
            code: "40001",
            message: "could not serialize access due to concurrent update",
          },
        }),
      ),
    ).toBe(true);
    expect(
      isConcurrencyConflict(
        new Prisma.PrismaClientKnownRequestError("raw deadlock", {
          code: "P2010",
          clientVersion: "6.16.0",
          meta: { code: "40P01", message: "deadlock detected" },
        }),
      ),
    ).toBe(true);
    expect(isConcurrencyConflict(new AppError("ERR-USR-024"))).toBe(false);

    let attempts = 0;
    const fakeDb = {
      $transaction: vi.fn(
        async (
          cb: (tx: Prisma.TransactionClient) => Promise<string>,
          txOpts?: unknown,
        ) => {
          attempts += 1;
          expect(txOpts).toEqual({
            maxWait: DEFAULT_TRANSACTION_MAX_WAIT_MS,
            timeout: DEFAULT_TRANSACTION_TIMEOUT_MS,
            isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          });
          if (attempts === 1) {
            throw { code: "P2028" };
          }
          if (attempts === 2) {
            throw { code: "40P01" };
          }
          return cb({} as Prisma.TransactionClient);
        },
      ),
    } as unknown as PrismaClient;

    const result = await runTransactionWithRetry(fakeDb, async () => "ok", {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      maxRetries: 2,
      baseDelayMs: 1,
    });
    expect(result).toBe("ok");
    expect(attempts).toBe(3);

    // Hết retry P2028 -> ERR-SYS-002 (409)
    const expiredDb = {
      $transaction: vi.fn(async () => {
        throw { code: "P2028" };
      }),
    } as unknown as PrismaClient;
    await expect(
      runTransactionWithRetry(expiredDb, async () => "never", {
        maxRetries: 1,
        baseDelayMs: 1,
      }),
    ).rejects.toMatchObject({ code: "ERR-SYS-002", status: 409 });
    expect(expiredDb.$transaction).toHaveBeenCalledTimes(2);

    // shouldRetry trả false -> dừng ngay và trả ERR-SYS-002
    const noRetryDb = {
      $transaction: vi.fn(async () => {
        throw { code: "P2034" };
      }),
    } as unknown as PrismaClient;
    await expect(
      runTransactionWithRetry(noRetryDb, async () => "never", {
        maxRetries: 2,
        baseDelayMs: 1,
        shouldRetry: () => false,
      }),
    ).rejects.toMatchObject({ code: "ERR-SYS-002", status: 409 });
    expect(noRetryDb.$transaction).toHaveBeenCalledTimes(1);

    // AppError không retry
    const appErrorDb = {
      $transaction: vi.fn(async () => {
        throw new AppError("ERR-USR-024");
      }),
    } as unknown as PrismaClient;
    await expect(
      runTransactionWithRetry(appErrorDb, async () => "never", {
        maxRetries: 2,
        baseDelayMs: 1,
      }),
    ).rejects.toMatchObject({ code: "ERR-USR-024", status: 409 });
    expect(appErrorDb.$transaction).toHaveBeenCalledTimes(1);
  });

  it("lockUserAccount khóa dòng User -> Item -> Booking -> DamageClaim, lọc query DB, ghi đúng 1 AuditLog và NTF-012 nguyên tử trong transaction", async () => {
    const events: string[] = [];
    const fakeTx = {} as Prisma.TransactionClient;

    vi.spyOn(adminUserRepository, "findActorById").mockResolvedValue({
      id: 1,
      role: "ADMIN",
      isActive: true,
    });
    vi.spyOn(bookingRepository, "findPolicyValue").mockResolvedValue({
      value: "48",
    });
    vi.spyOn(prisma, "$transaction").mockImplementation((callback) => {
      if (typeof callback === "function") {
        events.push("tx.begin");
        return callback(fakeTx).then((value) => {
          events.push("tx.commit");
          return value;
        });
      }
      return Promise.all(callback);
    });
    vi.spyOn(rowLockRepository, "lockUsers").mockImplementation(async () => {
      events.push("lock.User");
      return [
        {
          id: 6,
          email: "huy@gearloop.local",
          fullName: "Huy",
          role: "RENTER",
          isActive: true,
          createdAt: new Date("2026-11-01T00:00:00.000Z"),
        },
      ];
    });
    vi.spyOn(rowLockRepository, "lockItemsByOwnerId").mockImplementation(async () => {
      events.push("lock.Item");
      return [{ id: 11 }];
    });
    vi.spyOn(rowLockRepository, "lockBookingsForUser").mockImplementation(async () => {
      events.push("lock.Booking");
      return [{ id: 21 }];
    });
    vi.spyOn(rowLockRepository, "lockClaimsForBookings").mockImplementation(async () => {
      events.push("lock.DamageClaim");
      return [];
    });
    const listBookingsSpy = vi
      .spyOn(adminUserRepository, "listBookingsForUsers")
      .mockResolvedValue([]);
    vi.spyOn(adminUserRepository, "updateUserActiveState").mockImplementation(async () => {
      events.push("update.User");
      return { count: 1 };
    });
    const auditSpy = vi
      .spyOn(adminUserRepository, "createAuditLog")
      .mockImplementation(async () => {
        events.push("audit.user.lock");
        return dummyAuditLog;
      });
    vi.spyOn(adminUserRepository, "findUserById").mockResolvedValue({
      id: 6,
      email: "huy@gearloop.local",
      fullName: "Huy",
      role: "RENTER",
      isActive: false,
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
    });
    vi.spyOn(adminUserRepository, "listLatestUserModerationAudits").mockResolvedValue([]);
    const notifySpy = vi
      .spyOn(notificationRepository, "create")
      .mockImplementation(async (dbArg, input) => {
        events.push(`notify.${input.code}.${dbArg === fakeTx ? "tx" : "outside"}`);
        return {
          id: 1,
          userId: input.userId,
          code: input.code,
          bookingId: null,
          itemId: null,
          readAt: null,
          createdAt: new Date("2026-12-17T00:00:00.000Z"),
          booking: null,
          item: null,
        };
      });

    const result = await lockUserAccount(
      { id: 1, role: "ADMIN" },
      6,
      { reason: "   Vi phạm quy định bàn giao thiết bị   " },
    );

    expect(result.isActive).toBe(false);
    expect(auditSpy).toHaveBeenCalledTimes(1);
    expect(notifySpy).toHaveBeenCalledTimes(1);
    expect(listBookingsSpy).toHaveBeenCalledWith(
      [6],
      fakeTx,
      USER_LOCK_BOOKINGS_QUERY_FILTER,
    );
    expect(events).toEqual([
      "tx.begin",
      "lock.User",
      "lock.Item",
      "lock.Booking",
      "lock.DamageClaim",
      "update.User",
      "audit.user.lock",
      "notify.NTF-012.tx",
      "tx.commit",
    ]);
  });

  it("lockUserAccount bị chặn Q9 (RETURNED trong hạn 48h + HOLD) KHÔNG đổi dữ liệu và KHÔNG phát NTF-012", async () => {
    const fakeTx = {} as Prisma.TransactionClient;
    vi.spyOn(adminUserRepository, "findActorById").mockResolvedValue({
      id: 1,
      role: "ADMIN",
      isActive: true,
    });
    vi.spyOn(bookingRepository, "findPolicyValue").mockResolvedValue({
      value: "48",
    });
    vi.spyOn(prisma, "$transaction").mockImplementation((callback) => {
      if (typeof callback === "function") {
        return callback(fakeTx);
      }
      return Promise.all(callback);
    });
    vi.spyOn(rowLockRepository, "lockUsers").mockResolvedValue([
      {
        id: 6,
        email: "huy@gearloop.local",
        fullName: "Huy",
        role: "RENTER",
        isActive: true,
        createdAt: new Date("2026-11-01T00:00:00.000Z"),
      },
    ]);
    vi.spyOn(rowLockRepository, "lockItemsByOwnerId").mockResolvedValue([]);
    vi.spyOn(rowLockRepository, "lockBookingsForUser").mockResolvedValue([{ id: 30 }]);
    vi.spyOn(rowLockRepository, "lockClaimsForBookings").mockResolvedValue([]);
    vi.spyOn(adminUserRepository, "listBookingsForUsers").mockResolvedValue([
      {
        id: 30,
        itemId: 11,
        renterId: 6,
        startDate: new Date("2026-12-10"),
        endDate: new Date("2026-12-11"),
        status: "RETURNED",
        depositVnd: 1_000_000,
        returnedAt: new Date("2026-12-16T00:00:00.000Z"),
        item: { id: 11, title: "Sony A7", ownerId: 2 },
        ledgerEntries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000_000 }],
        claims: [],
      },
    ]);
    const updateSpy = vi.spyOn(adminUserRepository, "updateUserActiveState");
    const auditSpy = vi.spyOn(adminUserRepository, "createAuditLog");
    const notifySpy = vi.spyOn(notificationRepository, "create");

    await expect(
      lockUserAccount(
        { id: 1, role: "ADMIN" },
        6,
        { reason: "Lý do hợp lệ nhưng bị chặn do cọc chưa quyết toán" },
        { now: new Date("2026-12-17T00:00:00.000Z") },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-024", status: 409 });

    expect(updateSpy).not.toHaveBeenCalled();
    expect(auditSpy).not.toHaveBeenCalled();
    expect(notifySpy).not.toHaveBeenCalled();

    // Kiểm tra lý do sai Q10 -> ERR-USR-023 trước khi vào transaction
    await expect(
      lockUserAccount({ id: 1, role: "ADMIN" }, 6, { reason: "  ngắn  " }),
    ).rejects.toMatchObject({ code: "ERR-USR-023", status: 400 });
    expect(notifySpy).not.toHaveBeenCalled();

    // Bảo vệ tài khoản quản trị khác (role === ADMIN) -> ERR-USR-008
    vi.spyOn(rowLockRepository, "lockUsers").mockResolvedValue([
      {
        id: 99,
        email: "other-admin@gearloop.local",
        fullName: "Admin 2",
        role: "ADMIN",
        isActive: true,
        createdAt: new Date("2026-11-01T00:00:00.000Z"),
      },
    ]);
    await expect(
      lockUserAccount(
        { id: 1, role: "ADMIN" },
        99,
        { reason: "Không được khóa tài khoản quản trị khác" },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    expect(notifySpy).not.toHaveBeenCalled();
  });

  it("suspendItemListing khóa Item -> Booking, lọc query DB, ghi 1 AuditLog và NTF-013 nguyên tử trong transaction; bị chặn trả ERR-USR-020", async () => {
    const events: string[] = [];
    const fakeTx = {} as Prisma.TransactionClient;

    vi.spyOn(adminUserRepository, "findActorById").mockResolvedValue({
      id: 1,
      role: "ADMIN",
      isActive: true,
    });
    vi.spyOn(bookingRepository, "findPolicyValue").mockResolvedValue({
      value: "48",
    });
    vi.spyOn(prisma, "$transaction").mockImplementation((callback) => {
      if (typeof callback === "function") {
        events.push("tx.begin");
        return callback(fakeTx).then((value) => {
          events.push("tx.commit");
          return value;
        });
      }
      return Promise.all(callback);
    });
    vi.spyOn(rowLockRepository, "lockItems").mockImplementation(async () => {
      events.push("lock.Item");
      return [{ id: 10, ownerId: 2, title: "Sony A7 III", status: "ACTIVE" }];
    });
    vi.spyOn(rowLockRepository, "lockBookingsForItem").mockImplementation(async () => {
      events.push("lock.Booking");
      return [{ id: 50 }];
    });
    // RETURNED không chặn đình chỉ tin (Bảng T2 b: B4-B6)
    const listItemBookingsSpy = vi
      .spyOn(adminItemRepository, "listBookingsForItems")
      .mockResolvedValue([
        {
          id: 50,
          itemId: 10,
          startDate: new Date("2026-12-10"),
          endDate: new Date("2026-12-11"),
          status: "RETURNED",
          renter: { id: 6, fullName: "Huy" },
        },
      ]);
    vi.spyOn(adminItemRepository, "updateItemStatus").mockImplementation(async () => {
      events.push("update.Item");
      return { count: 1 };
    });
    const auditSpy = vi
      .spyOn(adminItemRepository, "createAuditLog")
      .mockImplementation(async () => {
        events.push("audit.item.suspend");
        return {
          ...dummyAuditLog,
          action: "item.suspend",
          entity: "Item",
          entityId: "10",
        };
      });
    vi.spyOn(adminItemRepository, "findItemDetailById").mockResolvedValue({
      id: 10,
      title: "Sony A7 III",
      status: "SUSPENDED",
      replacementValueVnd: 20_000_000,
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
      category: { id: 1, name: "Máy ảnh" },
      owner: {
        id: 2,
        fullName: "Mai",
        email: "mai@gearloop.local",
        isActive: true,
      },
    });
    vi.spyOn(adminItemRepository, "listLatestItemModerationAudits").mockResolvedValue([]);
    const notifySpy = vi
      .spyOn(notificationRepository, "create")
      .mockImplementation(async (dbArg, input) => {
        events.push(`notify.${input.code}.${dbArg === fakeTx ? "tx" : "outside"}`);
        return {
          id: 2,
          userId: input.userId,
          code: input.code,
          bookingId: null,
          itemId: input.itemId ?? null,
          readAt: null,
          createdAt: new Date("2026-12-17T00:00:00.000Z"),
          booking: null,
          item: { id: 10, title: "Sony A7 III", status: "SUSPENDED" },
        };
      });

    const suspended = await suspendItemListing(
      { id: 1, role: "ADMIN" },
      10,
      { reason: "Tin đăng chứa mô tả sai lệch thông số kỹ thuật" },
    );
    expect(suspended.status).toBe("SUSPENDED");
    expect(auditSpy).toHaveBeenCalledTimes(1);
    expect(notifySpy).toHaveBeenCalledTimes(1);
    expect(listItemBookingsSpy).toHaveBeenCalledWith(
      [10],
      fakeTx,
      ITEM_MODERATION_BOOKINGS_QUERY_FILTER,
    );
    expect(events).toEqual([
      "tx.begin",
      "lock.Item",
      "lock.Booking",
      "update.Item",
      "audit.item.suspend",
      "notify.NTF-013.tx",
      "tx.commit",
    ]);

    // Nếu bị chặn Q9 (DEPOSIT_HELD) -> ERR-USR-020, không phát thêm NTF-013
    notifySpy.mockClear();
    vi.spyOn(adminItemRepository, "listBookingsForItems").mockResolvedValue([
      {
        id: 51,
        itemId: 10,
        startDate: new Date("2026-12-20"),
        endDate: new Date("2026-12-21"),
        status: "DEPOSIT_HELD",
        renter: { id: 6, fullName: "Huy" },
      },
    ]);
    await expect(
      suspendItemListing(
        { id: 1, role: "ADMIN" },
        10,
        { reason: "Cố tình đình chỉ tin đang có booking mới" },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-020", status: 409 });
    expect(notifySpy).not.toHaveBeenCalled();

    // Kiểm tra unlock và restore hoạt động chuẩn, ghi 1 AuditLog và KHÔNG phát thông báo
    vi.spyOn(rowLockRepository, "lockUsers").mockResolvedValue([
      {
        id: 6,
        email: "huy@gearloop.local",
        fullName: "Huy",
        role: "RENTER",
        isActive: false,
        createdAt: new Date("2026-11-01T00:00:00.000Z"),
      },
    ]);
    vi.spyOn(adminUserRepository, "updateUserActiveState").mockResolvedValue({ count: 1 });
    const unlockAudit = vi
      .spyOn(adminUserRepository, "createAuditLog")
      .mockResolvedValue({ ...dummyAuditLog, action: "user.unlock" });
    vi.spyOn(adminUserRepository, "findUserById").mockResolvedValue({
      id: 6,
      email: "huy@gearloop.local",
      fullName: "Huy",
      role: "RENTER",
      isActive: true,
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
    });
    vi.spyOn(adminUserRepository, "listBookingsForUsers").mockResolvedValue([]);
    vi.spyOn(adminUserRepository, "listLatestUserModerationAudits").mockResolvedValue([]);

    const unlocked = await unlockUserAccount(
      { id: 1, role: "ADMIN" },
      6,
      { reason: "Đã xác minh và mở khóa tài khoản hợp lệ" },
    );
    expect(unlocked.isActive).toBe(true);
    expect(unlockAudit).toHaveBeenCalledTimes(1);
    expect(notifySpy).not.toHaveBeenCalled();

    vi.spyOn(rowLockRepository, "lockItems").mockResolvedValue([
      { id: 10, ownerId: 2, title: "Sony A7 III", status: "SUSPENDED" },
    ]);
    vi.spyOn(adminItemRepository, "updateItemStatus").mockResolvedValue({ count: 1 });
    const restoreAudit = vi
      .spyOn(adminItemRepository, "createAuditLog")
      .mockResolvedValue({
        ...dummyAuditLog,
        action: "item.restore",
        entity: "Item",
        entityId: "10",
      });
    vi.spyOn(adminItemRepository, "findItemDetailById").mockResolvedValue({
      id: 10,
      title: "Sony A7 III",
      status: "ACTIVE",
      replacementValueVnd: 20_000_000,
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
      category: { id: 1, name: "Máy ảnh" },
      owner: {
        id: 2,
        fullName: "Mai",
        email: "mai@gearloop.local",
        isActive: true,
      },
    });
    vi.spyOn(adminItemRepository, "listBookingsForItems").mockResolvedValue([]);

    const restored = await restoreItemListing(
      { id: 1, role: "ADMIN" },
      10,
      { reason: "Chủ đồ đã cập nhật lại đúng mô tả thiết bị" },
    );
    expect(restored.status).toBe("ACTIVE");
    expect(restoreAudit).toHaveBeenCalledTimes(1);
    expect(notifySpy).not.toHaveBeenCalled();
  });
});
