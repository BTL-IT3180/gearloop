import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../src/server/errors";
import {
  approveBookingRequest,
  createBookingRequest,
} from "../src/server/services/booking.service";
import { openClaim } from "../src/server/services/claim-review.service";
import {
  confirmBookingPickup,
  confirmBookingReturn,
  getBookingHandoverDetail,
} from "../src/server/services/condition-report.service";
import {
  listUserDepositHistory,
  settleDueDeposits,
} from "../src/server/services/deposit-history.service";
import { HOUR_MS } from "../src/server/utils/claim-window";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e4_f3_t5_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-09-01";
const CAPTURE_NOW = new Date("2030-09-05T10:00:00.000Z");

let adminConn: PrismaClient;
let db: PrismaClient;
let adminId: number;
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
      capturedAt: new Date("2030-09-05T09:50:00.000Z"),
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
    capturedAt: "2030-09-05T09:50:00.000Z",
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

async function createReturnedBookingWithNotOk(startDate: string, endDate: string) {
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
  return {
    bookingId: created.id,
    depositVnd: created.depositVnd,
    returnedAt: new Date(returned.booking.returnedAt!),
    notOkEntryId: returned.returnReport!.entries[0].id,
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

  const adminUser = await db.user.create({
    data: {
      email: "admin@claim-open-race.test",
      passwordHash: "unused",
      fullName: "Admin Claim Race",
      role: "ADMIN",
    },
  });
  adminId = adminUser.id;

  const owner = await db.user.create({
    data: {
      email: "owner@claim-open-race.test",
      passwordHash: "unused",
      fullName: "Owner Claim Race",
      role: "OWNER",
    },
  });
  ownerId = owner.id;

  const renter = await db.user.create({
    data: {
      email: "renter@claim-open-race.test",
      passwordHash: "unused",
      fullName: "Renter Claim Race",
      role: "RENTER",
    },
  });
  renterId = renter.id;

  const category = await db.category.create({
    data: {
      name: "Máy ảnh Claim Race",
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
      title: "Sony A7 IV Claim Race",
      replacementValueVnd: 38_500_000,
      status: "ACTIVE",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 500_000 }],
      },
      depositPolicy: { create: { percent: 50 } },
    },
  });
  itemId = item.id;

  await seedFreeDays(itemId, [
    "2030-09-01",
    "2030-09-02",
    "2030-09-05",
    "2030-09-06",
    "2030-09-10",
    "2030-09-11",
  ]);
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (adminConn) {
    await adminConn.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminConn.$disconnect();
  }
});

describe("E4-F3-T5 (#285): Kiểm thử đồng thời PostgreSQL thật khi mở khiếu nại và biên hết hạn", () => {
  it("2 yêu cầu mở khiếu nại đồng thời trên cùng đơn thuê chỉ tạo đúng 1 khiếu nại và gửi NTF-010 đúng 1 lần", async () => {
    const { bookingId, returnedAt, notOkEntryId } = await createReturnedBookingWithNotOk(
      "2030-09-01",
      "2030-09-02",
    );
    const owner = { id: ownerId, role: "OWNER" as const };
    const renter = { id: renterId, role: "RENTER" as const };
    const withinWindow = new Date(returnedAt.getTime() + HOUR_MS);

    const results = await Promise.allSettled([
      openClaim(
        owner,
        {
          bookingId,
          conditionReportEntryId: notOkEntryId,
          amountRequestedVnd: 500_000,
          reason: "Chủ đồ báo trầy xước vỏ máy",
        },
        undefined,
        withinWindow,
        db,
      ),
      openClaim(
        renter,
        {
          bookingId,
          conditionReportEntryId: notOkEntryId,
          amountRequestedVnd: 500_000,
          reason: "Người thuê phản đối mục hư hỏng",
        },
        undefined,
        withinWindow,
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

    const claims = await db.damageClaim.findMany({ where: { bookingId } });
    expect(claims).toHaveLength(1);
    expect(claims[0].status).toBe("OPEN");

    const openAudits = await db.auditLog.findMany({
      where: { entity: "DamageClaim", entityId: String(claims[0].id), action: "claim.open" },
    });
    expect(openAudits).toHaveLength(1);

    const expectedOtherPartyId = claims[0].openedById === ownerId ? renterId : ownerId;
    const notices = await db.notification.findMany({
      where: { bookingId, code: "NTF-010" },
      select: { userId: true },
    });
    expect(notices.map(({ userId }) => userId).sort((a, b) => a - b)).toEqual(
      [expectedOtherPartyId, adminId].sort((a, b) => a - b),
    );

    // Cả hai bên tham gia đều thấy lý do mở khiếu nại trên trang giao nhận/đơn thuê.
    const [ownerView, renterView] = await Promise.all([
      getBookingHandoverDetail(owner, bookingId, { db }),
      getBookingHandoverDetail(renter, bookingId, { db }),
    ]);
    expect(ownerView.claim?.reason).toBe(claims[0].reason);
    expect(renterView.claim?.reason).toBe(claims[0].reason);
    expect(ownerView.canOpenClaim).toBe(false);
    expect(renterView.canOpenClaim).toBe(false);
  });

  it("tranh chấp biên hết hạn: mở khiếu nại đồng thời tự hoàn cọc luôn loại trừ lẫn nhau, không mất claim hợp lệ", async () => {
    const { bookingId, depositVnd, returnedAt, notOkEntryId } = await createReturnedBookingWithNotOk(
      "2030-09-05",
      "2030-09-06",
    );
    expect(depositVnd).toBe(19_250_000);
    const owner = { id: ownerId, role: "OWNER" as const };
    const renter = { id: renterId, role: "RENTER" as const };
    const deadline = new Date(returnedAt.getTime() + 48 * HOUR_MS);

    // Trước mốc 1ms: không được tự giải ngân sớm.
    expect(
      await settleDueDeposits({ now: new Date(deadline.getTime() - 1), dbClient: db }),
    ).toEqual({ examinedCount: 0, settledCount: 0 });
    const beforeDeadlineHistory = await listUserDepositHistory(renter, undefined, db);
    expect(beforeDeadlineHistory.find((item) => item.bookingId === bookingId)?.balanceVnd).toBe(
      19_250_000,
    );
    expect(
      (await db.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { status: true } }))
        .status,
    ).toBe("RETURNED");

    const [openResult, releaseResult] = await Promise.allSettled([
      openClaim(
        owner,
        {
          bookingId,
          conditionReportEntryId: notOkEntryId,
          amountRequestedVnd: 500_000,
          reason: "Mở khiếu nại sát mốc 48 giờ",
        },
        undefined,
        new Date(deadline.getTime() - 1),
        db,
      ),
      settleDueDeposits({ now: deadline, dbClient: db }),
    ]);

    const bookingAfter = await db.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: { status: true },
    });
    const claimCount = await db.damageClaim.count({ where: { bookingId } });
    const releaseCount = await db.depositLedger.count({ where: { bookingId, type: "RELEASE" } });
    const ntf010Count = await db.notification.count({ where: { bookingId, code: "NTF-010" } });
    const ntf009Count = await db.notification.count({ where: { bookingId, code: "NTF-009" } });

    if (openResult.status === "fulfilled") {
      // Nhánh 1: Khiếu nại hợp lệ thắng khóa -> không được nhả cọc.
      expect(releaseResult.status).toBe("fulfilled");
      if (releaseResult.status === "fulfilled") {
        expect(releaseResult.value.settledCount).toBe(0);
      }
      expect(bookingAfter.status).toBe("RETURNED");
      expect(claimCount).toBe(1);
      expect(releaseCount).toBe(0);
      expect(ntf010Count).toBe(2);
      expect(ntf009Count).toBe(0);
    } else {
      // Nhánh 2: Tự hoàn cọc tại mốc hết hạn thắng khóa -> mở khiếu nại bị chặn, không tạo claim.
      expect(releaseResult.status).toBe("fulfilled");
      if (releaseResult.status === "fulfilled") {
        expect(releaseResult.value.settledCount).toBe(1);
      }
      expect(openResult.reason).toBeInstanceOf(AppError);
      expect((openResult.reason as AppError).code).toBe("ERR-USR-018");
      expect(bookingAfter.status).toBe("CLOSED");
      expect(claimCount).toBe(0);
      expect(releaseCount).toBe(1);
      expect(ntf010Count).toBe(0);
      expect(ntf009Count).toBe(2);
    }
  });

  it("tại đúng mốc hết hạn 48h: mở khiếu nại bị từ chối ERR-USR-012 và tự hoàn cọc thực thi đúng 1 lần", async () => {
    const { bookingId, returnedAt, notOkEntryId } = await createReturnedBookingWithNotOk(
      "2030-09-10",
      "2030-09-11",
    );
    const owner = { id: ownerId, role: "OWNER" as const };
    const renter = { id: renterId, role: "RENTER" as const };
    const deadline = new Date(returnedAt.getTime() + 48 * HOUR_MS);

    await expect(
      openClaim(
        owner,
        {
          bookingId,
          conditionReportEntryId: notOkEntryId,
          amountRequestedVnd: 500_000,
          reason: "Mở đúng mốc hết hạn",
        },
        undefined,
        deadline,
        db,
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-012" });

    expect(await db.damageClaim.count({ where: { bookingId } })).toBe(0);
    expect(await db.notification.count({ where: { bookingId, code: "NTF-010" } })).toBe(0);

    expect(await settleDueDeposits({ now: deadline, dbClient: db })).toEqual({
      examinedCount: 1,
      settledCount: 1,
    });
    const history = await listUserDepositHistory(renter, undefined, db);
    expect(history.find((item) => item.bookingId === bookingId)?.balanceVnd).toBe(0);
    expect(
      (await db.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { status: true } }))
        .status,
    ).toBe("CLOSED");
    expect(await db.depositLedger.count({ where: { bookingId, type: "RELEASE" } })).toBe(1);
    expect(await db.notification.count({ where: { bookingId, code: "NTF-009" } })).toBe(2);
  });
});
