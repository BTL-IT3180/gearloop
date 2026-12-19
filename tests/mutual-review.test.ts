import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient, type BookingStatus } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../src/server/errors";
import {
  createBookingReview,
  getBookingReviewStatus,
  getUserReviewSummary,
} from "../src/server/services/review.service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e4_f9_t2_${randomUUID().replaceAll("-", "")}`;
const utcDate = (dateStr: string) => new Date(`${dateStr}T00:00:00.000Z`);

let adminConn: PrismaClient;
let db: PrismaClient;
let adminUserId: number;
let ownerId: number;
let ownerArchivedOnlyId: number;
let ownerNoItemsId: number;
let renterId: number;
let outsiderRenterId: number;
let outsiderOwnerId: number;
let lockedRenterId: number;
let lockedOwnerId: number;
let activeItemId: number;
let archivedOwnerItemId: number;

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  adminConn = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await adminConn.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);
  const scopedUrl = url.toString();

  const migration = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: scopedUrl }, encoding: "utf8" },
  );
  if (migration.status !== 0) {
    throw new Error(
      `Cannot deploy migrations to isolated test schema: ${migration.stderr || migration.stdout}`,
    );
  }

  db = new PrismaClient({ datasources: { db: { url: scopedUrl } } });

  const users = await Promise.all([
    db.user.create({
      data: {
        email: "admin@mutual-review.test",
        passwordHash: "unused",
        fullName: "Admin Mutual Review",
        role: "ADMIN",
      },
    }),
    db.user.create({
      data: {
        email: "owner-active@mutual-review.test",
        passwordHash: "unused",
        fullName: "Secret Owner Name",
        role: "OWNER",
      },
    }),
    db.user.create({
      data: {
        email: "owner-archived@mutual-review.test",
        passwordHash: "unused",
        fullName: "Archived Owner",
        role: "OWNER",
      },
    }),
    db.user.create({
      data: {
        email: "owner-no-items@mutual-review.test",
        passwordHash: "unused",
        fullName: "Owner Without Items",
        role: "OWNER",
      },
    }),
    db.user.create({
      data: {
        email: "renter-main@mutual-review.test",
        passwordHash: "unused",
        fullName: "Secret Renter Name",
        role: "RENTER",
      },
    }),
    db.user.create({
      data: {
        email: "renter-outsider@mutual-review.test",
        passwordHash: "unused",
        fullName: "Outsider Renter",
        role: "RENTER",
      },
    }),
    db.user.create({
      data: {
        email: "owner-outsider@mutual-review.test",
        passwordHash: "unused",
        fullName: "Outsider Owner",
        role: "OWNER",
      },
    }),
    db.user.create({
      data: {
        email: "renter-locked@mutual-review.test",
        passwordHash: "unused",
        fullName: "Locked Renter",
        role: "RENTER",
        isActive: false,
      },
    }),
    db.user.create({
      data: {
        email: "owner-locked@mutual-review.test",
        passwordHash: "unused",
        fullName: "Locked Owner",
        role: "OWNER",
        isActive: false,
      },
    }),
  ]);

  adminUserId = users[0].id;
  ownerId = users[1].id;
  ownerArchivedOnlyId = users[2].id;
  ownerNoItemsId = users[3].id;
  renterId = users[4].id;
  outsiderRenterId = users[5].id;
  outsiderOwnerId = users[6].id;
  lockedRenterId = users[7].id;
  lockedOwnerId = users[8].id;

  const category = await db.category.create({
    data: { name: "Danh mục đánh giá hai chiều" },
  });

  const activeItem = await db.item.create({
    data: {
      ownerId,
      categoryId: category.id,
      title: "Sony FX3 Mutual Review",
      replacementValueVnd: 10_000_000,
      status: "ACTIVE",
    },
  });
  activeItemId = activeItem.id;

  const archivedItem = await db.item.create({
    data: {
      ownerId: ownerArchivedOnlyId,
      categoryId: category.id,
      title: "Lens Đã Ẩn",
      replacementValueVnd: 5_000_000,
      status: "ARCHIVED",
    },
  });
  archivedOwnerItemId = archivedItem.id;
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (adminConn) {
    await adminConn.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminConn.$disconnect();
  }
});

async function createBookingFixture(params: {
  itemId?: number;
  renterId?: number;
  status: BookingStatus;
  depositVnd?: number;
  ledger?: "SETTLED_RELEASE" | "SETTLED_DEDUCT_RELEASE" | "HELD_ONLY" | "PARTIAL_DEDUCT" | "NONE";
  claimStatus?: "OPEN" | "UNDER_REVIEW" | "RESOLVED";
}) {
  const depositVnd = params.depositVnd ?? 1_000_000;
  const targetItemId = params.itemId ?? activeItemId;
  const targetRenterId = params.renterId ?? renterId;

  const booking = await db.booking.create({
    data: {
      itemId: targetItemId,
      renterId: targetRenterId,
      startDate: utcDate("2030-11-01"),
      endDate: utcDate("2030-11-02"),
      status: params.status,
      totalVnd: 500_000,
      depositVnd,
    },
  });

  const ledgerMode = params.ledger ?? "NONE";
  if (ledgerMode !== "NONE" && depositVnd > 0) {
    await db.depositLedger.create({
      data: {
        bookingId: booking.id,
        type: "DEPOSIT_HELD",
        amountVnd: depositVnd,
        eventKey: `hold-${booking.id}`,
        reason: "Giữ cọc fixture",
      },
    });
    if (ledgerMode === "SETTLED_RELEASE") {
      await db.depositLedger.create({
        data: {
          bookingId: booking.id,
          type: "RELEASE",
          amountVnd: depositVnd,
          eventKey: `release-${booking.id}`,
          reason: "Hoàn cọc tự động",
        },
      });
    } else if (ledgerMode === "SETTLED_DEDUCT_RELEASE") {
      const deduct = Math.floor(depositVnd * 0.4);
      const release = depositVnd - deduct;
      await db.depositLedger.create({
        data: {
          bookingId: booking.id,
          type: "DEDUCT",
          amountVnd: deduct,
          eventKey: `resolve-${booking.id}`,
          reason: "Khấu trừ theo quyết định phân xử",
          createdById: adminUserId,
        },
      });
      await db.depositLedger.create({
        data: {
          bookingId: booking.id,
          type: "RELEASE",
          amountVnd: release,
          eventKey: `resolve-${booking.id}`,
          reason: "Hoàn phần cọc còn lại",
          createdById: adminUserId,
        },
      });
    } else if (ledgerMode === "PARTIAL_DEDUCT") {
      const deduct = Math.floor(depositVnd * 0.4);
      await db.depositLedger.create({
        data: {
          bookingId: booking.id,
          type: "DEDUCT",
          amountVnd: deduct,
          eventKey: `partial-${booking.id}`,
          reason: "Mới khấu trừ một phần, chưa hoàn dư",
          createdById: adminUserId,
        },
      });
    }
  }

  if (params.claimStatus) {
    const item = await db.item.findUniqueOrThrow({
      where: { id: targetItemId },
      select: { ownerId: true },
    });
    await db.damageClaim.create({
      data: {
        bookingId: booking.id,
        openedById: item.ownerId,
        status: params.claimStatus,
        reason: "Kiểm thử trạng thái khiếu nại",
        amountRequestedVnd: 400_000,
        ...(params.claimStatus === "RESOLVED"
          ? {
              amountAwardedVnd: 400_000,
              resolvedById: adminUserId,
              resolvedAt: new Date("2030-11-05T00:00:00.000Z"),
            }
          : {}),
      },
    });
  }

  return booking;
}

async function assertRejectedWithoutChangingAggregates(
  targetUserIds: readonly number[],
  expectedCode: string,
  expectedStatus: number,
  action: () => Promise<unknown>,
) {
  const adminActor = { id: adminUserId, role: "ADMIN" as const };
  const beforeSummaries = await Promise.all(
    targetUserIds.map((id) => getUserReviewSummary(adminActor, id, { db })),
  );
  const beforeTotalRows = await db.review.count();

  const err = await action().catch((e: unknown) => e);
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(expectedCode);
  expect((err as AppError).status).toBe(expectedStatus);

  const afterSummaries = await Promise.all(
    targetUserIds.map((id) => getUserReviewSummary(adminActor, id, { db })),
  );
  const afterTotalRows = await db.review.count();

  expect(afterTotalRows).toBe(beforeTotalRows);
  expect(afterSummaries).toEqual(beforeSummaries);
}

describe("E4-F9-T2 (#312): API & ràng buộc đánh giá hai chiều trên PostgreSQL thật", () => {
  it("AC-015-01: Renter và Owner chấm độc lập trên cùng lượt thuê CLOSED đã quyết toán (gồm cả booking cọc 0đ)", async () => {
    const ownerActor = { id: ownerId, role: "OWNER" as const };
    const renterActor = { id: renterId, role: "RENTER" as const };

    const booking = await createBookingFixture({
      status: "CLOSED",
      depositVnd: 1_000_000,
      ledger: "SETTLED_RELEASE",
    });

    // Trước khi chấm: cả hai đều được phép chấm.
    expect(await getBookingReviewStatus(renterActor, booking.id, { db })).toEqual({
      bookingId: booking.id,
      canReview: true,
      hasReviewed: false,
      ineligibleReason: null,
    });
    expect(await getBookingReviewStatus(ownerActor, booking.id, { db })).toEqual({
      bookingId: booking.id,
      canReview: true,
      hasReviewed: false,
      ineligibleReason: null,
    });

    // Renter chấm Owner.
    const renterReview = await createBookingReview(
      renterActor,
      booking.id,
      { rating: 5, comment: "  Thiết bị sạch, giao đúng hẹn  " },
      { db },
    );
    expect(renterReview).toMatchObject({
      bookingId: booking.id,
      rating: 5,
      comment: "Thiết bị sạch, giao đúng hẹn",
    });
    expect(Object.keys(renterReview).sort()).toEqual([
      "bookingId",
      "comment",
      "createdAt",
      "id",
      "rating",
    ]);

    // Trạng thái sau khi Renter chấm: Renter không chấm lại được; Owner vẫn thấy trạng thái riêng của mình.
    expect(await getBookingReviewStatus(renterActor, booking.id, { db })).toEqual({
      bookingId: booking.id,
      canReview: false,
      hasReviewed: true,
      ineligibleReason: null,
    });
    expect(await getBookingReviewStatus(ownerActor, booking.id, { db })).toEqual({
      bookingId: booking.id,
      canReview: true,
      hasReviewed: false,
      ineligibleReason: null,
    });

    // Owner chấm Renter không kèm comment.
    const ownerReview = await createBookingReview(
      ownerActor,
      booking.id,
      { rating: 4 },
      { db },
    );
    expect(ownerReview).toMatchObject({
      bookingId: booking.id,
      rating: 4,
      comment: null,
    });

    // Kiểm tra DB lưu đúng 2 bản ghi độc lập với authorId/targetId ngược chiều.
    const stored = await db.review.findMany({
      where: { bookingId: booking.id },
      orderBy: { id: "asc" },
    });
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({
      bookingId: booking.id,
      authorId: renterId,
      targetId: ownerId,
      rating: 5,
      comment: "Thiết bị sạch, giao đúng hẹn",
    });
    expect(stored[1]).toMatchObject({
      bookingId: booking.id,
      authorId: ownerId,
      targetId: renterId,
      rating: 4,
      comment: null,
    });

    // AuditLog ghi đủ 2 bản ghi review.create không chứa PII thừa.
    const audits = await db.auditLog.findMany({
      where: {
        action: "review.create",
        entity: "Review",
        entityId: { in: stored.map((r) => String(r.id)) },
      },
    });
    expect(audits).toHaveLength(2);

    // Booking CLOSED có depositVnd = 0 và không có dòng DepositLedger vẫn được đánh giá.
    const zeroDepositBooking = await createBookingFixture({
      status: "CLOSED",
      depositVnd: 0,
      ledger: "NONE",
    });
    const zeroReview = await createBookingReview(
      renterActor,
      zeroDepositBooking.id,
      { rating: 4 },
      { db },
    );
    expect(zeroReview.rating).toBe(4);
  });

  it("AC-015-02: Cho phép đánh giá hai chiều sau tranh chấp RESOLVED đã quyết toán đủ cọc về 0", async () => {
    const ownerActor = { id: ownerId, role: "OWNER" as const };
    const renterActor = { id: renterId, role: "RENTER" as const };

    const resolvedBooking = await createBookingFixture({
      status: "RESOLVED",
      depositVnd: 1_000_000,
      ledger: "SETTLED_DEDUCT_RELEASE",
      claimStatus: "RESOLVED",
    });

    // Hai bên gửi đồng thời (Promise.all) đều thành công độc lập.
    const [byRenter, byOwner] = await Promise.all([
      createBookingReview(renterActor, resolvedBooking.id, { rating: 5 }, { db }),
      createBookingReview(ownerActor, resolvedBooking.id, { rating: 3 }, { db }),
    ]);

    expect(byRenter.rating).toBe(5);
    expect(byOwner.rating).toBe(3);

    const rows = await db.review.findMany({ where: { bookingId: resolvedBooking.id } });
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.authorId === renterId)?.targetId).toBe(ownerId);
    expect(rows.find((r) => r.authorId === ownerId)?.targetId).toBe(renterId);
  });

  it("AC-015-04: Chặn gửi trùng tuần tự và gửi đồng thời (Promise.all) bằng 409 ERR-USR-027, không làm lệch tổng điểm/số lượt", async () => {
    const renterActor = { id: renterId, role: "RENTER" as const };
    const ownerActor = { id: ownerId, role: "OWNER" as const };

    // 1) Gửi trùng tuần tự.
    const seqBooking = await createBookingFixture({
      status: "CLOSED",
      depositVnd: 1_000_000,
      ledger: "SETTLED_RELEASE",
    });
    await createBookingReview(renterActor, seqBooking.id, { rating: 5 }, { db });

    await assertRejectedWithoutChangingAggregates(
      [ownerId, renterId],
      "ERR-USR-027",
      409,
      () => createBookingReview(renterActor, seqBooking.id, { rating: 1 }, { db }),
    );

    // 2) Gửi đồng thời 2 yêu cầu từ cùng một người (race condition -> bắt P2002 trả 409 ERR-USR-027).
    const raceBooking = await createBookingFixture({
      status: "CLOSED",
      depositVnd: 1_000_000,
      ledger: "SETTLED_RELEASE",
    });
    const adminActor = { id: adminUserId, role: "ADMIN" as const };
    const beforeOwnerSummary = await getUserReviewSummary(adminActor, ownerId, { db });

    const outcomes = await Promise.allSettled([
      createBookingReview(renterActor, raceBooking.id, { rating: 5 }, { db }),
      createBookingReview(renterActor, raceBooking.id, { rating: 2 }, { db }),
    ]);

    const fulfilled = outcomes.filter((r) => r.status === "fulfilled");
    const rejected = outcomes.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    if (rejected[0].status === "rejected") {
      expect(rejected[0].reason).toBeInstanceOf(AppError);
      expect((rejected[0].reason as AppError).code).toBe("ERR-USR-027");
      expect((rejected[0].reason as AppError).status).toBe(409);
    }

    const raceRows = await db.review.findMany({
      where: { bookingId: raceBooking.id, authorId: renterId },
    });
    expect(raceRows).toHaveLength(1);

    const afterOwnerSummary = await getUserReviewSummary(adminActor, ownerId, { db });
    expect(afterOwnerSummary.reviewCount).toBe(beforeOwnerSummary.reviewCount + 1);

    // Owner vẫn gửi được đánh giá của riêng mình trên raceBooking, và không gửi lần 2 được.
    await createBookingReview(ownerActor, raceBooking.id, { rating: 5 }, { db });
    await assertRejectedWithoutChangingAggregates(
      [ownerId, renterId],
      "ERR-USR-027",
      409,
      () => createBookingReview(ownerActor, raceBooking.id, { rating: 1 }, { db }),
    );
  });

  it("AC-015-03, AC-015-05, AC-015-06, AC-015-08: Mọi yêu cầu bị từ chối đều trả đúng mã lỗi và giữ nguyên tổng điểm & số lượt", async () => {
    const renterActor = { id: renterId, role: "RENTER" as const };
    const ownerActor = { id: ownerId, role: "OWNER" as const };
    const adminActor = { id: adminUserId, role: "ADMIN" as const };

    // 1) Các trạng thái booking không hợp lệ (gồm CANCELLED, chưa trả, đang tranh chấp...).
    for (const status of [
      "REQUESTED",
      "DEPOSIT_HELD",
      "APPROVED",
      "PICKED_UP",
      "RETURN_PENDING",
      "RETURNED",
      "DISPUTED",
      "CANCELLED",
    ] as const) {
      const ineligible = await createBookingFixture({
        status,
        depositVnd: 1_000_000,
        ledger: status === "CANCELLED" ? "SETTLED_RELEASE" : "HELD_ONLY",
      });

      expect(await getBookingReviewStatus(renterActor, ineligible.id, { db })).toEqual({
        bookingId: ineligible.id,
        canReview: false,
        hasReviewed: false,
        ineligibleReason: "ERR-USR-026",
      });

      await assertRejectedWithoutChangingAggregates(
        [ownerId, renterId],
        "ERR-USR-026",
        409,
        () => createBookingReview(renterActor, ineligible.id, { rating: 5 }, { db }),
      );
    }

    // 2) Tranh chấp chưa giải quyết (OPEN / UNDER_REVIEW) dù booking CLOSED/RESOLVED -> 409 ERR-USR-026.
    for (const claimStatus of ["OPEN", "UNDER_REVIEW"] as const) {
      const openClaimBooking = await createBookingFixture({
        status: "RESOLVED",
        depositVnd: 1_000_000,
        ledger: "SETTLED_RELEASE",
        claimStatus,
      });
      await assertRejectedWithoutChangingAggregates(
        [ownerId, renterId],
        "ERR-USR-026",
        409,
        () => createBookingReview(renterActor, openClaimBooking.id, { rating: 5 }, { db }),
      );
    }

    // 3) Chưa hoàn tất quyết toán cọc (số dư DepositLedger != 0) -> 409 ERR-USR-026.
    for (const ledger of ["HELD_ONLY", "PARTIAL_DEDUCT"] as const) {
      const unsettled = await createBookingFixture({
        status: "CLOSED",
        depositVnd: 1_000_000,
        ledger,
      });
      await assertRejectedWithoutChangingAggregates(
        [ownerId, renterId],
        "ERR-USR-026",
        409,
        () => createBookingReview(ownerActor, unsettled.id, { rating: 5 }, { db }),
      );
    }

    // Tạo một booking hợp lệ để kiểm thử các lỗi validation / spoofing / phân quyền.
    const validBooking = await createBookingFixture({
      status: "CLOSED",
      depositVnd: 1_000_000,
      ledger: "SETTLED_RELEASE",
    });

    // 4) AC-015-06: Điểm rating không hợp lệ (0, 6, 3.5, chuỗi) & comment > 500 ký tự -> 400 ERR-USR-005.
    for (const badPayload of [
      { rating: 0 },
      { rating: 6 },
      { rating: 3.5 },
      { rating: "5" },
      { rating: 5, comment: "x".repeat(501) },
    ]) {
      await assertRejectedWithoutChangingAggregates(
        [ownerId, renterId],
        "ERR-USR-005",
        400,
        () => createBookingReview(renterActor, validBooking.id, badPayload, { db }),
      );
    }

    // 5) AC-015-05: Client cố tình chèn targetId / authorId giả mạo -> 400 ERR-USR-005.
    for (const spoofedPayload of [
      { rating: 5, targetId: outsiderRenterId },
      { rating: 5, authorId: ownerId },
      { rating: 5, revieweeId: renterId },
    ]) {
      await assertRejectedWithoutChangingAggregates(
        [ownerId, renterId, outsiderRenterId],
        "ERR-USR-005",
        400,
        () => createBookingReview(renterActor, validBooking.id, spoofedPayload, { db }),
      );
    }

    // 6) AC-015-08: Chưa đăng nhập (401), tài khoản bị khóa (403 ERR-USR-011), ADMIN & người ngoài (403 ERR-USR-008), booking không tồn tại (404).
    await assertRejectedWithoutChangingAggregates(
      [ownerId, renterId],
      "ERR-SYS-003",
      401,
      () => createBookingReview(null, validBooking.id, { rating: 5 }, { db }),
    );
    await assertRejectedWithoutChangingAggregates(
      [ownerId, renterId],
      "ERR-USR-011",
      403,
      () =>
        createBookingReview(
          { id: lockedRenterId, role: "RENTER" },
          validBooking.id,
          { rating: 5 },
          { db },
        ),
    );
    await assertRejectedWithoutChangingAggregates(
      [ownerId, renterId],
      "ERR-USR-008",
      403,
      () => createBookingReview(adminActor, validBooking.id, { rating: 5 }, { db }),
    );
    await assertRejectedWithoutChangingAggregates(
      [ownerId, renterId],
      "ERR-USR-008",
      403,
      () =>
        createBookingReview(
          { id: outsiderRenterId, role: "RENTER" },
          validBooking.id,
          { rating: 5 },
          { db },
        ),
    );
    await assertRejectedWithoutChangingAggregates(
      [ownerId, renterId],
      "ERR-USR-008",
      403,
      () =>
        createBookingReview(
          { id: outsiderOwnerId, role: "OWNER" },
          validBooking.id,
          { rating: 5 },
          { db },
        ),
    );
    await assertRejectedWithoutChangingAggregates(
      [ownerId, renterId],
      "ERR-USR-004",
      404,
      () => createBookingReview(renterActor, 999_999_999, { rating: 5 }, { db }),
    );
  });

  it("AC-015-07 & AC-015-08: Tổng hợp điểm hồ sơ kiểm tra quyền chặt chẽ và ẩn danh tính người chấm + chi tiết lượt thuê", async () => {
    const adminActor = { id: adminUserId, role: "ADMIN" as const };
    const ownerActor = { id: ownerId, role: "OWNER" as const };
    const renterActor = { id: renterId, role: "RENTER" as const };
    const outsiderRenterActor = { id: outsiderRenterId, role: "RENTER" as const };
    const outsiderOwnerActor = { id: outsiderOwnerId, role: "OWNER" as const };
    const archivedOwnerActor = { id: ownerArchivedOnlyId, role: "OWNER" as const };

    // Người chưa có đánh giá -> averageRating: null, reviewCount: 0.
    expect(await getUserReviewSummary(outsiderRenterActor, outsiderRenterId, { db })).toEqual({
      targetUserId: outsiderRenterId,
      averageRating: null,
      reviewCount: 0,
    });

    // Tạo 2 đánh giá riêng cho ownerArchivedOnlyId (điểm 5 và 4 -> trung bình 4.5) từ renterId.
    const b1 = await createBookingFixture({
      itemId: archivedOwnerItemId,
      renterId,
      status: "CLOSED",
      depositVnd: 0,
      ledger: "NONE",
    });
    const b2 = await createBookingFixture({
      itemId: archivedOwnerItemId,
      renterId,
      status: "CLOSED",
      depositVnd: 0,
      ledger: "NONE",
    });
    await createBookingReview(
      renterActor,
      b1.id,
      { rating: 5, comment: "Nhận xét bí mật không được lộ" },
      { db },
    );
    await createBookingReview(renterActor, b2.id, { rating: 4 }, { db });

    // 1) Chính chủ xem được.
    const selfSummary = await getUserReviewSummary(
      archivedOwnerActor,
      ownerArchivedOnlyId,
      { db },
    );
    expect(selfSummary).toEqual({
      targetUserId: ownerArchivedOnlyId,
      averageRating: 4.5,
      reviewCount: 2,
    });

    // Kiểm tra quyền riêng tư tuyệt đối trên payload tổng hợp.
    expect(Object.keys(selfSummary).sort()).toEqual([
      "averageRating",
      "reviewCount",
      "targetUserId",
    ]);
    const serialized = JSON.stringify(selfSummary);
    expect(serialized).not.toContain("Secret Renter Name");
    expect(serialized).not.toContain("renter-main@mutual-review.test");
    expect(serialized).not.toContain("authorId");
    expect(serialized).not.toContain("bookingId");
    expect(serialized).not.toContain("comment");
    expect(serialized).not.toContain("Nhận xét bí mật");

    // 2) Renter từng đặt đồ của ownerArchivedOnlyId vẫn xem được dù tin đã ARCHIVED.
    expect(await getUserReviewSummary(renterActor, ownerArchivedOnlyId, { db })).toEqual(
      selfSummary,
    );

    // 3) Owner đã có booking với renterId được xem tổng hợp của renterId.
    const renterSummarySeenByOwner = await getUserReviewSummary(ownerActor, renterId, { db });
    expect(renterSummarySeenByOwner.targetUserId).toBe(renterId);
    expect(renterSummarySeenByOwner.reviewCount).toBeGreaterThan(0);
    expect(Object.keys(renterSummarySeenByOwner).sort()).toEqual([
      "averageRating",
      "reviewCount",
      "targetUserId",
    ]);

    // 4) Người dùng đã đăng nhập bất kỳ được xem tổng hợp của Owner đang có tin ACTIVE.
    const activeOwnerSummary = await getUserReviewSummary(outsiderRenterActor, ownerId, { db });
    expect(activeOwnerSummary.targetUserId).toBe(ownerId);
    expect(activeOwnerSummary.reviewCount).toBeGreaterThan(0);

    // 5) ADMIN xem được mọi tài khoản, kể cả tài khoản bị khóa.
    expect(await getUserReviewSummary(adminActor, lockedOwnerId, { db })).toEqual({
      targetUserId: lockedOwnerId,
      averageRating: null,
      reviewCount: 0,
    });

    // 6) Từ chối người không có quyền:
    // - Chưa đăng nhập -> 401 ERR-SYS-003.
    await expect(getUserReviewSummary(null, ownerId, { db })).rejects.toMatchObject({
      code: "ERR-SYS-003",
      status: 401,
    });
    // - Tài khoản người gọi bị khóa -> 403 ERR-USR-011.
    await expect(
      getUserReviewSummary({ id: lockedRenterId, role: "RENTER" }, ownerId, { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });
    // - Renter lạ xem Renter khác không có booking chung -> 403 ERR-USR-008.
    await expect(
      getUserReviewSummary(outsiderRenterActor, renterId, { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    // - Owner lạ xem Renter chưa từng đặt đồ của mình -> 403 ERR-USR-008.
    await expect(
      getUserReviewSummary(outsiderOwnerActor, renterId, { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    // - Người lạ xem Owner chỉ có tin ARCHIVED (hoặc không có tin ACTIVE) và chưa từng đặt -> 403 ERR-USR-008.
    await expect(
      getUserReviewSummary(outsiderRenterActor, ownerArchivedOnlyId, { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    await expect(
      getUserReviewSummary(outsiderRenterActor, ownerNoItemsId, { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    // - Người không phải ADMIN xem hồ sơ bị khóa hoặc không tồn tại -> 404 ERR-USR-004.
    await expect(
      getUserReviewSummary(renterActor, lockedOwnerId, { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });
    await expect(
      getUserReviewSummary(renterActor, 999_999_999, { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });
  });

  it("Ràng buộc mức PostgreSQL: CHECK rating 1..5, CHECK authorId <> targetId, đúng cặp tham gia và append-only", async () => {
    const booking = await createBookingFixture({
      status: "CLOSED",
      depositVnd: 0,
      ledger: "NONE",
    });

    // rating ngoài 1..5 bị DB CHECK từ chối (23514).
    for (const invalidRating of [0, 6, -2]) {
      await expect(
        db.$executeRaw`
          INSERT INTO "Review" ("bookingId", "authorId", "targetId", "rating")
          VALUES (${booking.id}, ${renterId}, ${ownerId}, ${invalidRating})
        `,
      ).rejects.toMatchObject({ code: "P2010", meta: { code: "23514" } });
    }

    // Tự đánh giá (authorId = targetId) bị DB CHECK từ chối (23514).
    await expect(
      db.$executeRaw`
        INSERT INTO "Review" ("bookingId", "authorId", "targetId", "rating")
        VALUES (${booking.id}, ${renterId}, ${renterId}, 5)
      `,
    ).rejects.toMatchObject({ code: "P2010", meta: { code: "23514" } });

    // Người ngoài hoặc sai cặp đối diện bị trigger Review_check_integrity từ chối (23514).
    await expect(
      db.$executeRaw`
        INSERT INTO "Review" ("bookingId", "authorId", "targetId", "rating")
        VALUES (${booking.id}, ${outsiderRenterId}, ${ownerId}, 5)
      `,
    ).rejects.toMatchObject({ code: "P2010", meta: { code: "23514" } });

    // Chèn bản ghi hợp lệ, sau đó xác minh UPDATE và DELETE bị chặn (append-only, 23514).
    const created = await db.review.create({
      data: {
        bookingId: booking.id,
        authorId: renterId,
        targetId: ownerId,
        rating: 5,
        comment: "Bản ghi bất biến",
      },
    });

    await expect(
      db.$executeRaw`UPDATE "Review" SET "rating" = 1 WHERE "id" = ${created.id}`,
    ).rejects.toMatchObject({ code: "P2010", meta: { code: "23514" } });

    await expect(
      db.$executeRaw`DELETE FROM "Review" WHERE "id" = ${created.id}`,
    ).rejects.toMatchObject({ code: "P2010", meta: { code: "23514" } });
  });

  it("Migration bảo toàn dữ liệu: giữ nguyên 100% bản ghi Review cũ và backfill đúng targetId trước/sau chuyển đổi", async () => {
    const migSchema = `e4_f9_t2_mig_${randomUUID().replaceAll("-", "")}`;
    const baseUrl = requireTestDatabaseUrl();
    const migUrl = new URL(baseUrl.toString());
    migUrl.searchParams.set("schema", migSchema);

    const migrationsRoot = path.resolve(process.cwd(), "prisma", "migrations");
    const targetMigrationDir = "20261219010000_mutual_review_contract";
    const allMigrationDirs = readdirSync(migrationsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const priorMigrationDirs = allMigrationDirs.filter((dir) => dir < targetMigrationDir);

    const executeSqlInSchema = (sql: string) => {
      const result = spawnSync(
        process.execPath,
        [
          "node_modules/prisma/build/index.js",
          "db",
          "execute",
          "--stdin",
          "--schema",
          "prisma/schema.prisma",
        ],
        {
          env: { ...process.env, DATABASE_URL: migUrl.toString() },
          input: `SET search_path TO "${migSchema}";\n${sql}`,
          encoding: "utf8",
        },
      );
      if (result.status !== 0) {
        throw new Error(`db execute failed: ${result.stderr || result.stdout}`);
      }
    };

    let migDb: PrismaClient | undefined;
    try {
      await adminConn.$executeRawUnsafe(`CREATE SCHEMA "${migSchema}"`);

      // 1) Dựng schema trước migration 20261219010000_mutual_review_contract.
      for (const dir of priorMigrationDirs) {
        const sql = readFileSync(path.join(migrationsRoot, dir, "migration.sql"), "utf8");
        executeSqlInSchema(sql);
      }

      migDb = new PrismaClient({ datasources: { db: { url: migUrl.toString() } } });

      const migOwner = await migDb.user.create({
        data: {
          email: "mig-owner@mutual-review.test",
          passwordHash: "unused",
          fullName: "Mig Owner",
          role: "OWNER",
        },
      });
      const migRenter = await migDb.user.create({
        data: {
          email: "mig-renter@mutual-review.test",
          passwordHash: "unused",
          fullName: "Mig Renter",
          role: "RENTER",
        },
      });
      const migCategory = await migDb.category.create({
        data: { name: "Mig Category" },
      });
      const migItem = await migDb.item.create({
        data: {
          ownerId: migOwner.id,
          categoryId: migCategory.id,
          title: "Mig Camera",
          replacementValueVnd: 5_000_000,
        },
      });
      const migBooking1 = await migDb.booking.create({
        data: {
          itemId: migItem.id,
          renterId: migRenter.id,
          startDate: utcDate("2030-11-01"),
          endDate: utcDate("2030-11-02"),
          status: "CLOSED",
          totalVnd: 400_000,
          depositVnd: 0,
        },
      });
      const migBooking2 = await migDb.booking.create({
        data: {
          itemId: migItem.id,
          renterId: migRenter.id,
          startDate: utcDate("2030-11-05"),
          endDate: utcDate("2030-11-06"),
          status: "CLOSED",
          totalVnd: 400_000,
          depositVnd: 0,
        },
      });

      // Chèn 2 bản ghi Review theo schema cũ (chưa có targetId).
      await migDb.$executeRaw`
        INSERT INTO "Review" ("bookingId", "authorId", "rating", "comment")
        VALUES (${migBooking1.id}, ${migRenter.id}, 5, 'Legacy renter review')
      `;
      await migDb.$executeRaw`
        INSERT INTO "Review" ("bookingId", "authorId", "rating", "comment")
        VALUES (${migBooking2.id}, ${migOwner.id}, 4, 'Legacy owner review')
      `;

      const [{ count: beforeCount }] = await migDb.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count FROM "Review"
      `;
      expect(Number(beforeCount)).toBe(2);

      // 2) Chạy migration 20261219010000_mutual_review_contract trên dữ liệu hiện có.
      const targetSql = readFileSync(
        path.join(migrationsRoot, targetMigrationDir, "migration.sql"),
        "utf8",
      );
      executeSqlInSchema(`BEGIN;\n${targetSql}\nCOMMIT;`);

      // 3) Xác minh 100% bản ghi cũ được giữ nguyên và backfill đúng targetId.
      const migratedReviews = await migDb.review.findMany({
        orderBy: { bookingId: "asc" },
      });
      expect(migratedReviews).toHaveLength(Number(beforeCount));
      expect(migratedReviews[0]).toMatchObject({
        bookingId: migBooking1.id,
        authorId: migRenter.id,
        targetId: migOwner.id,
        rating: 5,
        comment: "Legacy renter review",
      });
      expect(migratedReviews[1]).toMatchObject({
        bookingId: migBooking2.id,
        authorId: migOwner.id,
        targetId: migRenter.id,
        rating: 4,
        comment: "Legacy owner review",
      });

      // 4) Bên còn lại trên booking cũ giờ có thể gửi đánh giá thứ 2, còn gửi trùng bị chặn P2002.
      const secondSide = await migDb.review.create({
        data: {
          bookingId: migBooking1.id,
          authorId: migOwner.id,
          targetId: migRenter.id,
          rating: 5,
          comment: "Owner review after migration",
        },
      });
      expect(secondSide.targetId).toBe(migRenter.id);

      await expect(
        migDb.review.create({
          data: {
            bookingId: migBooking1.id,
            authorId: migRenter.id,
            targetId: migOwner.id,
            rating: 3,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });

      await expect(
        migDb.$executeRaw`
          INSERT INTO "Review" ("bookingId", "authorId", "targetId", "rating")
          VALUES (${migBooking2.id}, ${migRenter.id}, ${migOwner.id}, 6)
        `,
      ).rejects.toMatchObject({ code: "P2010", meta: { code: "23514" } });
    } finally {
      await migDb?.$disconnect();
      await adminConn.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS "${migSchema}" CASCADE`,
      );
    }
  }, 30_000);
});
