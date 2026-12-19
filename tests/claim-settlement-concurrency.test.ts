import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatNotification } from "../src/lib/notifications";
import { AppError } from "../src/server/errors";
import { notificationRepository } from "../src/server/repositories/notification.repository";
import {
  approveBookingRequest,
  createBookingRequest,
} from "../src/server/services/booking.service";
import {
  getClaimDetail,
  listResolvedClaims,
  openClaim,
  resolveClaim,
  startClaimReview,
} from "../src/server/services/claim-review.service";
import {
  confirmBookingPickup,
  confirmBookingReturn,
  getBookingHandoverDetail,
} from "../src/server/services/condition-report.service";
import { HOUR_MS } from "../src/server/utils/claim-window";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e4_f3_t6_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-10-01";
const CAPTURE_NOW = new Date("2030-10-05T10:00:00.000Z");

let adminConn: PrismaClient;
let db: PrismaClient;
let adminOneId: number;
let adminTwoId: number;
let ownerId: number;
let renterId: number;
let checklistItemId: number;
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
      capturedAt: new Date("2030-10-05T09:50:00.000Z"),
      expiresAt: new Date(CAPTURE_NOW.getTime() + 24 * HOUR_MS),
    },
  });
  const counterparty =
    phase === "PICKUP"
      ? { id: ownerId, role: "OWNER" as const }
      : { id: renterId, role: "RENTER" as const };
  const handover = await getBookingHandoverDetail(counterparty, bookingId, { db });
  const otcCode =
    phase === "PICKUP"
      ? handover.handoverOtc.pickup.counterpartyCode
      : handover.handoverOtc.return.counterpartyCode;

  return {
    otcCode,
    capturedAt: "2030-10-05T09:50:00.000Z",
    note: state === "NOT_OK" ? "Phát hiện vết trầy xước thân máy khi trả" : "Nguyên vẹn",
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

async function createUnderReviewClaim(startDate: string, endDate: string, openingReason: string) {
  const created = await createBookingRequest(
    { id: renterId, role: "RENTER" },
    { itemId, startDate, endDate },
    { db, todayUtc: TODAY },
  );
  await approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db });
  await confirmBookingPickup(
    { id: renterId, role: "RENTER" },
    created.id,
    await buildReportPayload("OK", renterId, created.id, "PICKUP"),
    { db, now: CAPTURE_NOW },
  );
  const returned = await confirmBookingReturn(
    { id: ownerId, role: "OWNER" },
    created.id,
    await buildReportPayload("NOT_OK", ownerId, created.id, "RETURN"),
    { db, now: CAPTURE_NOW },
  );
  const returnedAt = new Date(returned.booking.returnedAt!);
  const opened = await openClaim(
    { id: ownerId, role: "OWNER" },
    {
      bookingId: created.id,
      conditionReportEntryId: returned.returnReport!.entries[0].id,
      amountRequestedVnd: 1_500_000,
      reason: openingReason,
    },
    undefined,
    new Date(returnedAt.getTime() + HOUR_MS),
    db,
  );
  await startClaimReview({ id: adminOneId, role: "ADMIN" }, String(opened.id), undefined, db);
  return {
    bookingId: created.id,
    claimId: opened.id,
    depositVnd: created.depositVnd,
  };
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

  const adminOne = await db.user.create({
    data: {
      email: "admin1@claim-resolve-race.test",
      passwordHash: "unused",
      fullName: "Admin Một",
      role: "ADMIN",
    },
  });
  adminOneId = adminOne.id;

  const adminTwo = await db.user.create({
    data: {
      email: "admin2@claim-resolve-race.test",
      passwordHash: "unused",
      fullName: "Admin Hai",
      role: "ADMIN",
    },
  });
  adminTwoId = adminTwo.id;

  const owner = await db.user.create({
    data: {
      email: "owner@claim-resolve-race.test",
      passwordHash: "unused",
      fullName: "Chủ Thiết Bị",
      role: "OWNER",
    },
  });
  ownerId = owner.id;

  const renter = await db.user.create({
    data: {
      email: "renter@claim-resolve-race.test",
      passwordHash: "unused",
      fullName: "Người Thuê",
      role: "RENTER",
    },
  });
  renterId = renter.id;

  const category = await db.category.create({
    data: {
      name: "Máy ảnh Claim Resolve Race",
      checklistItems: {
        create: [{ label: "Thân máy không trầy xước", required: true }],
      },
    },
    include: { checklistItems: true },
  });
  checklistItemId = category.checklistItems[0].id;

  const item = await db.item.create({
    data: {
      ownerId,
      categoryId: category.id,
      title: "Sony A7 IV Resolve Race",
      replacementValueVnd: 38_500_000,
      status: "ACTIVE",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 500_000 }],
      },
      depositPolicy: { create: { percent: 50 } },
    },
  });
  itemId = item.id;

  await seedFreeDays(itemId, ["2030-10-01", "2030-10-02"]);
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (adminConn) {
    await adminConn.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminConn.$disconnect();
  }
});

describe("E4-F3-T6 (#286): Kiểm thử đồng thời PostgreSQL thật khi phán quyết khiếu nại", () => {
  it("gửi đồng thời 2 phán quyết khác nhau cho cùng 1 khiếu nại chỉ 1 có hiệu lực, không trừ tiền hay gửi NTF-011 hai lần", async () => {
    const openingReason = "Chủ thiết bị ghi nhận vết trầy sâu trên cạnh máy lúc trả";
    const { bookingId, claimId, depositVnd } = await createUnderReviewClaim(
      "2030-10-01",
      "2030-10-02",
      openingReason,
    );
    expect(depositVnd).toBe(19_250_000);

    const ntf010CountBefore = await db.notification.count({
      where: { bookingId, code: "NTF-010" },
    });

    const decisionOne = {
      admin: { id: adminOneId, role: "ADMIN" as const },
      amountAwardedVnd: 500_000,
      amountReleasedVnd: 18_750_000,
      reason: "Admin 1 xác nhận vết trầy xước hợp lệ, trừ đúng 500.000 VND",
    };
    const decisionTwo = {
      admin: { id: adminTwoId, role: "ADMIN" as const },
      amountAwardedVnd: 0,
      amountReleasedVnd: 19_250_000,
      reason: "Admin 2 bác yêu cầu khấu trừ vì vết trầy đã có từ trước",
    };

    const results = await Promise.allSettled([
      resolveClaim(
        decisionOne.admin,
        String(claimId),
        { amountAwardedVnd: decisionOne.amountAwardedVnd, reason: `  ${decisionOne.reason}  ` },
        undefined,
        db,
      ),
      resolveClaim(
        decisionTwo.admin,
        String(claimId),
        { amountAwardedVnd: decisionTwo.amountAwardedVnd, reason: `  ${decisionTwo.reason}  ` },
        undefined,
        db,
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    if (rejected[0].status === "rejected") {
      expect(rejected[0].reason).toBeInstanceOf(AppError);
      expect((rejected[0].reason as AppError).code).toBe("ERR-USR-018");
    }

    const claim = await db.damageClaim.findUniqueOrThrow({ where: { id: claimId } });
    const winner = claim.resolvedById === adminOneId ? decisionOne : decisionTwo;
    expect(claim).toMatchObject({
      status: "RESOLVED",
      reason: openingReason,
      amountAwardedVnd: winner.amountAwardedVnd,
      resolvedById: winner.admin.id,
    });

    const booking = await db.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(booking.status).toBe("RESOLVED");

    const settlementLedger = await db.depositLedger.findMany({
      where: { bookingId, type: { not: "DEPOSIT_HELD" } },
      orderBy: { id: "asc" },
    });
    const expectedLedger = [
      ...(winner.amountAwardedVnd > 0
        ? [{ type: "DEDUCT", amountVnd: winner.amountAwardedVnd }]
        : []),
      ...(winner.amountReleasedVnd > 0
        ? [{ type: "RELEASE", amountVnd: winner.amountReleasedVnd }]
        : []),
    ];
    expect(settlementLedger).toHaveLength(expectedLedger.length);
    expect(settlementLedger).toMatchObject(
      expectedLedger.map((entry) => ({
        ...entry,
        eventKey: `claim:${claimId}:resolve`,
        reason: winner.reason,
        createdById: winner.admin.id,
      })),
    );
    const totalSettled = settlementLedger.reduce((sum, entry) => sum + entry.amountVnd, 0);
    expect(totalSettled).toBe(19_250_000);

    // Đúng 1 mục AuditLog claim.resolve, không ghi đúp.
    const resolveAudits = await db.auditLog.findMany({
      where: { entity: "DamageClaim", entityId: String(claimId), action: "claim.resolve" },
    });
    expect(resolveAudits).toHaveLength(1);
    expect(resolveAudits[0]).toMatchObject({
      actorId: winner.admin.id,
      detail: {
        bookingId,
        reason: winner.reason,
        amountAwardedVnd: winner.amountAwardedVnd,
        amountReleasedVnd: winner.amountReleasedVnd,
      },
    });

    // Không phát thêm NTF-010 khi phán quyết; phát đúng 2 NTF-011 (Owner + Renter) kèm đúng lý do đã lưu.
    expect(await db.notification.count({ where: { bookingId, code: "NTF-010" } })).toBe(
      ntf010CountBefore,
    );
    const ntf011 = await db.notification.findMany({
      where: { bookingId, code: "NTF-011" },
      orderBy: { userId: "asc" },
      select: { userId: true },
    });
    expect(ntf011).toEqual([ownerId, renterId].sort((a, b) => a - b).map((userId) => ({ userId })));

    for (const userId of [ownerId, renterId]) {
      const notices = await notificationRepository.listByUser(
        userId,
        { limit: 20, unreadOnly: false },
        db,
      );
      expect(notices.map(formatNotification)).toContainEqual(
        expect.objectContaining({
          bookingId,
          code: "NTF-011",
          message: expect.stringContaining(`Lý do phân xử: ${winner.reason}.`),
        }),
      );
    }

    // Màn hình bàn giao (2 bên) và lịch sử khiếu nại đã giải quyết (Admin) đều có cả 2 lý do.
    const [ownerHandover, renterHandover, adminDetail, resolvedHistory] = await Promise.all([
      getBookingHandoverDetail({ id: ownerId, role: "OWNER" }, bookingId, { db }),
      getBookingHandoverDetail({ id: renterId, role: "RENTER" }, bookingId, { db }),
      getClaimDetail(winner.admin, String(claimId), db),
      listResolvedClaims(winner.admin, db),
    ]);
    expect(ownerHandover.claim).toMatchObject({
      reason: openingReason,
      resolutionReason: winner.reason,
      amountAwardedVnd: winner.amountAwardedVnd,
    });
    expect(renterHandover.claim).toMatchObject({
      reason: openingReason,
      resolutionReason: winner.reason,
      amountAwardedVnd: winner.amountAwardedVnd,
    });
    expect(adminDetail).toMatchObject({
      reason: openingReason,
      resolutionReason: winner.reason,
      amountAwardedVnd: winner.amountAwardedVnd,
    });
    expect(resolvedHistory).toContainEqual(
      expect.objectContaining({
        id: claimId,
        reason: openingReason,
        resolutionReason: winner.reason,
        amountAwardedVnd: winner.amountAwardedVnd,
      }),
    );
  });
});
