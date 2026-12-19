import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeDeposit } from "../src/features/deposits/rules";
import { AppError } from "../src/server/errors";
import {
  restoreItemListing,
  suspendItemListing,
} from "../src/server/services/admin-item.service";
import {
  lockUserAccount,
  unlockUserAccount,
} from "../src/server/services/admin-user.service";
import {
  approveBookingRequest,
  createBookingRequest,
  rejectBookingRequest,
} from "../src/server/services/booking.service";
import {
  openClaim,
  resolveClaim,
  startClaimReview,
} from "../src/server/services/claim-review.service";
import {
  confirmBookingPickup,
  confirmBookingReturn,
  getBookingHandoverDetail,
} from "../src/server/services/condition-report.service";
import { settleDueDeposits } from "../src/server/services/deposit-history.service";
import { HOUR_MS } from "../src/server/utils/claim-window";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e4_f2_t4_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-08-01";
const CAPTURE_NOW = new Date("2030-08-05T10:00:00.000Z");

let adminConn: PrismaClient;
let db: PrismaClient;
let adminId: number;
let ownerId: number;
let renterId: number;
let otherRenterId: number;
let checklistItemId: number;
let categoryId: number;
let itemId: number;

function utcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

async function seedFreeDays(targetItemId: number, dates: readonly string[]) {
  await db.calendarDay.createMany({
    data: dates.map((d) => ({
      itemId: targetItemId,
      date: utcDate(d),
      kind: "FREE",
    })),
  });
}

// Biên bản chỉ nhận ảnh đã tải lên đúng booking/phase/người gửi (#281): ghi trước bản ghi upload chờ gắn.
async function buildReportPayload(
  state: "OK" | "NOT_OK",
  uploaderId: number,
  bookingId: number,
  phase: "PICKUP" | "RETURN",
) {
  const filename = `${randomUUID()}.jpg`;
  await db.conditionPhotoUpload.create({
    data: {
      filename,
      uploaderId,
      bookingId,
      phase,
      mimeType: "image/jpeg",
      sizeBytes: 1024,
      capturedAt: new Date("2030-08-05T09:50:00.000Z"),
      expiresAt: new Date(CAPTURE_NOW.getTime() + 24 * HOUR_MS),
    },
  });
  const booking = await db.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: { renterId: true, item: { select: { ownerId: true } } },
  });
  const counterparty =
    phase === "PICKUP"
      ? { id: booking.item.ownerId, role: "OWNER" as const }
      : { id: booking.renterId, role: "RENTER" as const };
  const handover = await getBookingHandoverDetail(counterparty, bookingId, { db });
  const otcCode =
    phase === "PICKUP"
      ? handover.handoverOtc.pickup.counterpartyCode
      : handover.handoverOtc.return.counterpartyCode;

  return {
    otcCode,
    capturedAt: "2030-08-05T09:50:00.000Z",
    note: state === "NOT_OK" ? "Có vết trầy trên thân máy khi trả" : "Nguyên vẹn",
    entries: [
      {
        checklistItemId,
        state,
        note: state === "NOT_OK" ? "Trầy xước vỏ máy" : null,
        photoUrl: `/api/uploads/condition-photos/${filename}`,
      },
    ],
  };
}

async function createPickedUpBooking(
  startDate: string,
  endDate: string,
  targetRenterId = renterId,
  targetItemId = itemId,
) {
  const created = await createBookingRequest(
    { id: targetRenterId, role: "RENTER" },
    { itemId: targetItemId, startDate, endDate },
    { db, todayUtc: TODAY },
  );
  await approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db });
  await confirmBookingPickup(
    { id: targetRenterId, role: "RENTER" },
    created.id,
    await buildReportPayload("OK", targetRenterId, created.id, "PICKUP"),
    { db, now: CAPTURE_NOW },
  );
  return created.id;
}

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  adminConn = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await adminConn.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);

  const migration = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    {
      env: { ...process.env, DATABASE_URL: url.toString() },
      encoding: "utf8",
    },
  );
  if (migration.status !== 0) {
    throw new Error(
      `Cannot deploy migrations to isolated test schema: ${migration.stderr}`,
    );
  }

  db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await db.policySetting.createMany({
    data: [
      { key: "deposit_cap_percent", value: "50" },
      { key: "claim_window_hours", value: "48" },
      { key: "suspension_threshold", value: "3" },
    ],
  });

  const adminUser = await db.user.create({
    data: {
      email: "admin@moderation-race.test",
      passwordHash: "unused",
      fullName: "Admin Concurrency",
      role: "ADMIN",
    },
  });
  adminId = adminUser.id;

  const owner = await db.user.create({
    data: {
      email: "owner@moderation-race.test",
      passwordHash: "unused",
      fullName: "Owner Concurrency",
      role: "OWNER",
    },
  });
  ownerId = owner.id;

  const renter = await db.user.create({
    data: {
      email: "renter@moderation-race.test",
      passwordHash: "unused",
      fullName: "Renter Concurrency",
      role: "RENTER",
    },
  });
  renterId = renter.id;

  const otherRenter = await db.user.create({
    data: {
      email: "other-renter@moderation-race.test",
      passwordHash: "unused",
      fullName: "Other Renter Concurrency",
      role: "RENTER",
    },
  });
  otherRenterId = otherRenter.id;

  const category = await db.category.create({
    data: {
      name: "Máy ảnh Concurrency",
      checklistItems: {
        create: [{ label: "Thân máy không trầy xước", required: true }],
      },
    },
    include: { checklistItems: true },
  });
  checklistItemId = category.checklistItems[0].id;
  categoryId = category.id;

  const item = await db.item.create({
    data: {
      ownerId,
      categoryId: category.id,
      title: "Sony A7 IV Concurrency",
      replacementValueVnd: 20_000_000,
      status: "ACTIVE",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 400_000 }],
      },
      depositPolicy: { create: { percent: 30 } },
    },
  });
  itemId = item.id;

  await seedFreeDays(itemId, [
    "2030-08-01",
    "2030-08-02",
    "2030-08-05",
    "2030-08-06",
    "2030-08-10",
    "2030-08-11",
    "2030-08-15",
    "2030-08-16",
    "2030-08-20",
    "2030-08-21",
    "2030-08-25",
    "2030-08-26",
  ]);
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (adminConn) {
    await adminConn.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminConn.$disconnect();
  }
});

describe("E4-F2-T4 (#280): Kiểm thử đồng thời PostgreSQL thật cho kiểm duyệt Q9 + đặt thuê/trả đồ/khiếu nại/quyết toán", () => {
  it("Kịch bản 1: Renter đang PICKED_UP — Admin khóa tài khoản đồng thời Owner xác nhận trả đồ", async () => {
    const bookingId = await createPickedUpBooking("2030-08-01", "2030-08-02");
    const admin = { id: adminId, role: "ADMIN" as const };
    const owner = { id: ownerId, role: "OWNER" as const };

    const returnPayload = await buildReportPayload("OK", ownerId, bookingId, "RETURN");
    const [lockResult, returnResult] = await Promise.allSettled([
      lockUserAccount(
        admin,
        renterId,
        { reason: "Khóa tài khoản người thuê đồng thời lúc xác nhận trả đồ" },
        { db },
      ),
      confirmBookingReturn(owner, bookingId, returnPayload, {
        db,
        now: CAPTURE_NOW,
      }),
    ]);

    // Trả đồ PHẢI thành công; khóa tài khoản PHẢI bị chặn ERR-USR-024 (cả trước khi trả lẫn sau khi trả còn cọc HOLD).
    expect(returnResult.status).toBe("fulfilled");
    expect(lockResult.status).toBe("rejected");
    if (lockResult.status === "rejected") {
      expect(lockResult.reason).toBeInstanceOf(AppError);
      expect((lockResult.reason as AppError).code).toBe("ERR-USR-024");
      expect((lockResult.reason as AppError).status).toBe(409);
    }

    const booking = await db.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { ledgerEntries: true, claims: true },
    });
    expect(booking.status).toBe("RETURNED");
    expect(booking.returnedAt).not.toBeNull();
    expect(summarizeDeposit(booking.ledgerEntries)).toEqual({
      heldVnd: 6_000_000,
      balanceVnd: 6_000_000,
    });
    expect(booking.claims).toHaveLength(0);

    const renterAfter = await db.user.findUniqueOrThrow({
      where: { id: renterId },
      select: { isActive: true },
    });
    expect(renterAfter.isActive).toBe(true);

    expect(
      await db.auditLog.count({
        where: { entity: "User", entityId: String(renterId), action: "user.lock" },
      }),
    ).toBe(0);
    expect(
      await db.notification.count({
        where: { userId: renterId, code: "NTF-012" },
      }),
    ).toBe(0);
    expect(
      await db.notification.count({
        where: { userId: renterId, bookingId, code: "NTF-008" },
      }),
    ).toBe(1);

    // Dọn booking sang CLOSED qua tự hoàn sau 48h để các kịch bản sau chạy sạch.
    await settleDueDeposits({
      now: new Date(booking.returnedAt!.getTime() + 48 * HOUR_MS),
      dbClient: db,
    });
  });

  it("Kịch bản 2a: RETURNED còn cọc HOLD + DamageClaim UNDER_REVIEW — khóa tài khoản đồng thời quyết toán (resolveClaim)", async () => {
    const bookingId = await createPickedUpBooking("2030-08-05", "2030-08-06");
    const admin = { id: adminId, role: "ADMIN" as const };
    const owner = { id: ownerId, role: "OWNER" as const };

    const returned = await confirmBookingReturn(
      owner,
      bookingId,
      await buildReportPayload("NOT_OK", ownerId, bookingId, "RETURN"),
      { db, now: CAPTURE_NOW },
    );
    const notOkEntryId = returned.returnReport!.entries[0].id;
    const openedClaim = await openClaim(
      owner,
      {
        bookingId,
        conditionReportEntryId: notOkEntryId,
        amountRequestedVnd: 1_500_000,
        reason: "Thân máy bị trầy xước rõ sau khi trả",
      },
      undefined,
      new Date(Date.parse(returned.booking.returnedAt!) + 60_000),
      db,
    );
    await startClaimReview(admin, String(openedClaim.id), undefined, db);

    const [lockResult, resolveResult] = await Promise.allSettled([
      lockUserAccount(
        admin,
        renterId,
        { reason: "Khóa tài khoản người thuê đồng thời lúc phân xử khiếu nại" },
        { db },
      ),
      resolveClaim(
        admin,
        String(openedClaim.id),
        {
          amountAwardedVnd: 1_200_000,
          deductPercent: 20,
          reason: "Phân xử khấu trừ 20% cọc theo bằng chứng biên bản trả",
        },
        undefined,
        db,
      ),
    ]);

    // Quyết toán PHẢI thành công và không deadlock.
    expect(resolveResult.status).toBe("fulfilled");

    const booking = await db.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { ledgerEntries: true, claims: true },
    });
    expect(booking.status).toBe("RESOLVED");
    expect(booking.claims).toHaveLength(1);
    expect(booking.claims[0].status).toBe("RESOLVED");
    expect(summarizeDeposit(booking.ledgerEntries)).toEqual({
      heldVnd: 6_000_000,
      balanceVnd: 0,
    });

    const renterAfter = await db.user.findUniqueOrThrow({
      where: { id: renterId },
      select: { isActive: true },
    });
    const lockAudits = await db.auditLog.count({
      where: { entity: "User", entityId: String(renterId), action: "user.lock" },
    });
    const ntf012Count = await db.notification.count({
      where: { userId: renterId, code: "NTF-012" },
    });

    if (lockResult.status === "fulfilled") {
      // Khóa chạy sau khi resolveClaim đã commit -> trạng thái nhất quán 100%
      expect(renterAfter.isActive).toBe(false);
      expect(lockAudits).toBe(1);
      expect(ntf012Count).toBe(1);
      // Mở khóa lại để tiếp tục kịch bản sau
      await unlockUserAccount(
        admin,
        renterId,
        { reason: "Mở khóa lại sau khi kiểm tra tương tranh hoàn tất" },
        { db },
      );
    } else {
      // Khóa chạy trước khi resolveClaim commit -> bị chặn ERR-USR-024, không đổi DB, không phát NTF-012
      expect(lockResult.reason).toBeInstanceOf(AppError);
      expect((lockResult.reason as AppError).code).toBe("ERR-USR-024");
      expect(renterAfter.isActive).toBe(true);
      expect(lockAudits).toBe(0);
      expect(ntf012Count).toBe(0);
    }
  });

  it("Kịch bản 2b: RETURNED còn cọc HOLD + DamageClaim UNDER_REVIEW — đình chỉ tin đồng thời đặt thuê mới và quyết toán", async () => {
    const bookingId = await createPickedUpBooking("2030-08-10", "2030-08-11");
    const admin = { id: adminId, role: "ADMIN" as const };
    const owner = { id: ownerId, role: "OWNER" as const };

    const returned = await confirmBookingReturn(
      owner,
      bookingId,
      await buildReportPayload("NOT_OK", ownerId, bookingId, "RETURN"),
      { db, now: CAPTURE_NOW },
    );
    const notOkEntryId = returned.returnReport!.entries[0].id;
    const openedClaim = await openClaim(
      owner,
      {
        bookingId,
        conditionReportEntryId: notOkEntryId,
        amountRequestedVnd: 1_000_000,
        reason: "Trầy xước ống kính trên biên bản trả",
      },
      undefined,
      new Date(Date.parse(returned.booking.returnedAt!) + 60_000),
      db,
    );
    await startClaimReview(admin, String(openedClaim.id), undefined, db);

    const suspendAuditsBefore = await db.auditLog.count({
      where: { entity: "Item", entityId: String(itemId), action: "item.suspend" },
    });
    const ntf013Before = await db.notification.count({
      where: { userId: ownerId, itemId, code: "NTF-013" },
    });

    const [suspendResult, newBookingResult, resolveResult] =
      await Promise.allSettled([
        suspendItemListing(
          admin,
          itemId,
          { reason: "Đình chỉ tin đăng đồng thời lúc có yêu cầu đặt mới và phân xử" },
          { db },
        ),
        createBookingRequest(
          { id: otherRenterId, role: "RENTER" },
          { itemId, startDate: "2030-08-15", endDate: "2030-08-16" },
          { db, todayUtc: TODAY },
        ),
        resolveClaim(
          admin,
          String(openedClaim.id),
          {
            amountAwardedVnd: 600_000,
            deductPercent: 10,
            reason: "Phân xử 10% cọc đồng thời với thao tác đình chỉ tin",
          },
          undefined,
          db,
        ),
      ]);

    // Quyết toán khiếu nại luôn thành công độc lập với Item.status
    expect(resolveResult.status).toBe("fulfilled");
    const settledBooking = await db.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { ledgerEntries: true, claims: true },
    });
    expect(settledBooking.status).toBe("RESOLVED");
    expect(settledBooking.claims[0].status).toBe("RESOLVED");
    expect(summarizeDeposit(settledBooking.ledgerEntries).balanceVnd).toBe(0);

    // Giữa suspendItemListing và createBookingRequest, chỉ ĐÚNG MỘT bên được thắng theo thứ tự tuyến tính!
    const itemAfter = await db.item.findUniqueOrThrow({
      where: { id: itemId },
      select: { status: true },
    });
    const newBookings = await db.booking.findMany({
      where: {
        itemId,
        renterId: otherRenterId,
        startDate: utcDate("2030-08-15"),
      },
    });
    const suspendAuditsDelta =
      (await db.auditLog.count({
        where: { entity: "Item", entityId: String(itemId), action: "item.suspend" },
      })) - suspendAuditsBefore;
    const ntf013Delta =
      (await db.notification.count({
        where: { userId: ownerId, itemId, code: "NTF-013" },
      })) - ntf013Before;

    if (suspendResult.status === "fulfilled") {
      expect(newBookingResult.status).toBe("rejected");
      if (newBookingResult.status === "rejected") {
        expect(newBookingResult.reason).toBeInstanceOf(AppError);
        expect(["ERR-USR-004", "ERR-SYS-002"]).toContain(
          (newBookingResult.reason as AppError).code,
        );
      }
      expect(itemAfter.status).toBe("SUSPENDED");
      expect(newBookings).toHaveLength(0);
      expect(suspendAuditsDelta).toBe(1);
      expect(ntf013Delta).toBe(1);

      await restoreItemListing(
        admin,
        itemId,
        { reason: "Khôi phục tin đăng sau kiểm thử đồng thời" },
        { db },
      );
    } else {
      expect(newBookingResult.status).toBe("fulfilled");
      expect(suspendResult.reason).toBeInstanceOf(AppError);
      expect((suspendResult.reason as AppError).code).toBe("ERR-USR-020");
      expect(itemAfter.status).toBe("ACTIVE");
      expect(newBookings).toHaveLength(1);
      expect(newBookings[0].status).toBe("DEPOSIT_HELD");
      expect(suspendAuditsDelta).toBe(0);
      expect(ntf013Delta).toBe(0);

      // Dọn booking mới về CANCELLED để kịch bản tiếp theo chỉ còn đúng booking đang thử nghiệm.
      if (newBookingResult.status === "fulfilled") {
        await rejectBookingRequest(
          owner,
          newBookingResult.value.id,
          { reason: "Dọn dẹp sau kịch bản kiểm thử đồng thời" },
          { db },
        );
      }
    }
  });

  it("Kịch bản 2c: RETURNED chưa quyết toán — khóa tài khoản đồng thời mở khiếu nại (openClaim) luôn bị chặn ERR-USR-024", async () => {
    const isolatedItem = await db.item.create({
      data: {
        ownerId,
        categoryId,
        title: "Sony A7 IV Isolated 2c",
        replacementValueVnd: 20_000_000,
        status: "ACTIVE",
        rateTiers: {
          create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 400_000 }],
        },
        depositPolicy: { create: { percent: 30 } },
      },
    });
    await seedFreeDays(isolatedItem.id, ["2030-08-20", "2030-08-21"]);

    const bookingId = await createPickedUpBooking(
      "2030-08-20",
      "2030-08-21",
      renterId,
      isolatedItem.id,
    );
    const admin = { id: adminId, role: "ADMIN" as const };
    const owner = { id: ownerId, role: "OWNER" as const };

    const returned = await confirmBookingReturn(
      owner,
      bookingId,
      await buildReportPayload("NOT_OK", ownerId, bookingId, "RETURN"),
      { db, now: CAPTURE_NOW },
    );
    const notOkEntryId = returned.returnReport!.entries[0].id;

    const lockAuditsBefore = await db.auditLog.count({
      where: { entity: "User", entityId: String(ownerId), action: "user.lock" },
    });
    const ntf012Before = await db.notification.count({
      where: { userId: ownerId, code: "NTF-012" },
    });

    const [lockResult, openClaimResult] = await Promise.allSettled([
      lockUserAccount(
        admin,
        ownerId,
        { reason: "Khóa chủ thiết bị khi lượt thuê RETURNED đồng thời mở claim" },
        { db },
      ),
      openClaim(
        owner,
        {
          bookingId,
          conditionReportEntryId: notOkEntryId,
          amountRequestedVnd: 900_000,
          reason: "Hư hại phát hiện khi bàn giao trả thiết bị",
        },
        undefined,
        new Date(Date.parse(returned.booking.returnedAt!) + 60_000),
        db,
      ),
    ]);

    expect(openClaimResult.status).toBe("fulfilled");
    expect(lockResult.status).toBe("rejected");
    if (lockResult.status === "rejected") {
      expect(lockResult.reason).toBeInstanceOf(AppError);
      expect((lockResult.reason as AppError).code).toBe("ERR-USR-024");
    }

    expect(
      (await db.user.findUniqueOrThrow({ where: { id: ownerId }, select: { isActive: true } }))
        .isActive,
    ).toBe(true);
    expect(
      (await db.auditLog.count({
        where: { entity: "User", entityId: String(ownerId), action: "user.lock" },
      })) - lockAuditsBefore,
    ).toBe(0);
    expect(
      (await db.notification.count({
        where: { userId: ownerId, code: "NTF-012" },
      })) - ntf012Before,
    ).toBe(0);
    expect(
      await db.damageClaim.count({ where: { bookingId, status: "OPEN" } }),
    ).toBe(1);
  });
});
