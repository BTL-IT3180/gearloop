import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient, type LedgerEntryType } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../src/server/errors";
import {
  approveBookingRequest,
  createBookingRequest,
} from "../src/server/services/booking.service";
import { getClaimDetail } from "../src/server/services/claim-review.service";
import {
  confirmBookingPickup,
  confirmBookingReturn,
  getBookingHandoverDetail,
} from "../src/server/services/condition-report.service";
import {
  listUserDepositHistory,
  settleDueDeposits,
} from "../src/server/services/deposit-history.service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e3_f1_f2_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-07-01";
const CAPTURE_TIME = new Date("2030-07-10T09:30:00.000Z");

let adminDb: PrismaClient;
let db: PrismaClient;
let adminUserId: number;
let ownerId: number;
let otherOwnerId: number;
let renterId: number;
let otherRenterId: number;
let itemId: number;
let checklistIds: number[];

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

async function createApprovedBooking(startDate: string, endDate: string) {
  const created = await createBookingRequest(
    { id: renterId, role: "RENTER" },
    { itemId, startDate, endDate },
    { db, todayUtc: TODAY },
  );
  return approveBookingRequest(
    { id: ownerId, role: "OWNER" },
    created.id,
    { db },
  );
}

async function expectLedgerSnapshot(
  bookingId: number,
  expected: readonly { type: LedgerEntryType; amountVnd: number }[],
) {
  const entries = await db.depositLedger.findMany({
    where: { bookingId },
    orderBy: { id: "asc" },
    select: { type: true, amountVnd: true },
  });
  expect(entries).toEqual(expected);

  const heldVnd = entries
    .filter(({ type }) => type === "DEPOSIT_HELD")
    .reduce((sum, entry) => sum + entry.amountVnd, 0);
  const outflowVnd = entries
    .filter(({ type }) => type === "RELEASE" || type === "DEDUCT")
    .reduce((sum, entry) => sum + entry.amountVnd, 0);

  expect(entries.filter(({ type }) => type === "DEPOSIT_HELD")).toHaveLength(1);
  expect(outflowVnd).toBeLessThanOrEqual(heldVnd);
}

/** Ghi ảnh chờ (#281) cho mọi ảnh trong biên bản để lượt gửi hợp lệ gắn được ảnh do hệ thống lưu. */
async function registerPhotos<T extends { photoUrl?: string }>(
  uploaderId: number,
  bookingId: number,
  phase: "PICKUP" | "RETURN",
  entries: T[],
): Promise<T[]> {
  for (const entry of entries) {
    const filename = entry.photoUrl?.split("/").pop();
    if (!filename) continue;
    await db.conditionPhotoUpload.create({
      data: {
        filename,
        uploaderId,
        bookingId,
        phase,
        mimeType: filename.endsWith(".png") ? "image/png" : "image/jpeg",
        sizeBytes: 1024,
        capturedAt: CAPTURE_TIME,
        expiresAt: new Date(CAPTURE_TIME.getTime() + 24 * 60 * 60 * 1000),
      },
    });
  }
  return entries;
}

function buildValidEntries(overrides?: {
  firstState?: "OK" | "NOT_OK";
  firstNote?: string;
  firstPhotoUrl?: string | null;
}) {
  return checklistIds.map((checklistItemId, index) => ({
    checklistItemId,
    state: index === 0 ? (overrides?.firstState ?? "OK") : "OK",
    note: index === 0 ? overrides?.firstNote : undefined,
    photoUrl:
      index === 0
        ? overrides?.firstPhotoUrl === undefined
          ? `/api/uploads/condition-photos/${randomUUID()}.jpg`
          : (overrides.firstPhotoUrl ?? undefined)
        : undefined,
  }));
}

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  adminDb = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await adminDb.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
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
    ],
  });

  const adminUser = await db.user.create({
    data: {
      email: "admin@gearloop.local",
      passwordHash: "unused",
      fullName: "Quản trị viên",
      role: "ADMIN",
    },
  });
  adminUserId = adminUser.id;

  const owner = await db.user.create({
    data: {
      email: "owner@handover.test",
      passwordHash: "unused",
      fullName: "Chủ máy",
      role: "OWNER",
    },
  });
  ownerId = owner.id;

  const otherOwner = await db.user.create({
    data: {
      email: "other-owner@handover.test",
      passwordHash: "unused",
      fullName: "Chủ khác",
      role: "OWNER",
    },
  });
  otherOwnerId = otherOwner.id;

  const renter = await db.user.create({
    data: {
      email: "renter@handover.test",
      passwordHash: "unused",
      fullName: "Người thuê A",
      role: "RENTER",
    },
  });
  renterId = renter.id;

  const otherRenter = await db.user.create({
    data: {
      email: "other-renter@handover.test",
      passwordHash: "unused",
      fullName: "Người thuê B",
      role: "RENTER",
    },
  });
  otherRenterId = otherRenter.id;

  const category = await db.category.create({
    data: {
      name: "Máy ảnh Handover",
      checklistItems: {
        create: [
          { label: "Cảm biến không bụi", required: true },
          { label: "Tình trạng vỏ ngoài", required: true },
          { label: "Pin và sạc đầy đủ", required: true },
        ],
      },
    },
    include: {
      checklistItems: { orderBy: { id: "asc" } },
    },
  });
  checklistIds = category.checklistItems.map((c) => c.id);

  const item = await db.item.create({
    data: {
      ownerId,
      categoryId: category.id,
      title: "Sony A7 IV",
      replacementValueVnd: 40_000_000,
      status: "ACTIVE",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 600_000 }],
      },
      depositPolicy: { create: { percent: 25 } },
    },
  });
  itemId = item.id;

  await seedFreeDays(itemId, [
    "2030-07-01",
    "2030-07-02",
    "2030-07-05",
    "2030-07-06",
    "2030-07-10",
    "2030-07-11",
    "2030-07-15",
    "2030-07-16",
    "2030-07-20",
    "2030-07-21",
    "2030-07-25",
    "2030-07-26",
  ]);
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (adminDb) {
    await adminDb.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminDb.$disconnect();
  }
});

describe("E3-F1 (US-010) & E3-F2 (US-011): Giao nhận & biên bản tình trạng", () => {
  it("AC-010-01 & AC-011-01 & AC-011-05: Renter nhận đồ -> PICKED_UP -> Owner trả đồ -> RETURNED (DB returnedAt + 48h auto-release)", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-01", endDate: "2030-07-02" },
      { db, todayUtc: TODAY },
    );
    await expectLedgerSnapshot(created.id, [
      { type: "DEPOSIT_HELD", amountVnd: 10_000_000 },
    ]);

    const approved = await approveBookingRequest(
      { id: ownerId, role: "OWNER" },
      created.id,
      { db },
    );
    expect(approved.status).toBe("APPROVED");
    await expectLedgerSnapshot(approved.id, [
      { type: "DEPOSIT_HELD", amountVnd: 10_000_000 },
    ]);

    const afterPickup = await confirmBookingPickup(
      { id: renterId, role: "RENTER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:20:00.000Z",
        note: "Đã kiểm tra tại điểm hẹn",
        entries: await registerPhotos(renterId, approved.id, "PICKUP", buildValidEntries()),
      },
      { db, now: CAPTURE_TIME },
    );

    expect(afterPickup.booking.status).toBe("PICKED_UP");
    expect(afterPickup.pickupReport?.phase).toBe("PICKUP");
    expect(afterPickup.pickupReport?.capturedAt).toBe("2030-07-10T09:20:00.000Z");
    expect(afterPickup.pickupReport?.entries).toHaveLength(3);
    expect(afterPickup.pickupReport?.entries[0].labelSnapshot).toBe(
      "Cảm biến không bụi",
    );
    expect(afterPickup.canSubmitPickup).toBe(false);
    await expectLedgerSnapshot(approved.id, [
      { type: "DEPOSIT_HELD", amountVnd: 10_000_000 },
    ]);

    const ntf007 = await db.notification.findFirst({
      where: { bookingId: approved.id, userId: ownerId, code: "NTF-007" },
    });
    expect(ntf007).not.toBeNull();

    const afterReturn = await confirmBookingReturn(
      { id: ownerId, role: "OWNER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:25:00.000Z",
        note: "Nhận lại máy đầy đủ phụ kiện",
        entries: await registerPhotos(ownerId, approved.id, "RETURN", buildValidEntries()),
      },
      { db, now: CAPTURE_TIME },
    );

    expect(afterReturn.booking.status).toBe("RETURNED");
    expect(afterReturn.booking.returnedAt).not.toBeNull();
    expect(afterReturn.booking.claimWindowHours).toBe(48);
    expect(afterReturn.booking.autoReleaseDeadlineAt).not.toBeNull();
    expect(afterReturn.returnReport?.phase).toBe("RETURN");
    expect(afterReturn.returnReport?.capturedAt).toBe("2030-07-10T09:25:00.000Z");
    expect(afterReturn.canSubmitReturn).toBe(false);
    await expectLedgerSnapshot(approved.id, [
      { type: "DEPOSIT_HELD", amountVnd: 10_000_000 },
    ]);

    const reloaded = await getBookingHandoverDetail(
      { id: renterId, role: "RENTER" },
      approved.id,
      { db },
    );
    expect(reloaded.pickupReport?.capturedAt).toBe("2030-07-10T09:20:00.000Z");
    expect(reloaded.returnReport?.capturedAt).toBe("2030-07-10T09:25:00.000Z");

    const returnedAtMs = new Date(afterReturn.booking.returnedAt!).getTime();
    const deadlineMs = new Date(
      afterReturn.booking.autoReleaseDeadlineAt!,
    ).getTime();
    expect(deadlineMs - returnedAtMs).toBe(48 * 60 * 60 * 1000);

    const ntf008 = await db.notification.findFirst({
      where: { bookingId: approved.id, userId: renterId, code: "NTF-008" },
    });
    expect(ntf008).not.toBeNull();

    // Trước 48h (sau 24h) chưa tự nhả cọc
    await db.$transaction(async (tx) => {
      const at24h = await listUserDepositHistory(
        { id: renterId, role: "RENTER" },
        tx,
      );
      const current = at24h.find((b) => b.bookingId === approved.id);
      expect(current?.balanceVnd).toBe(10_000_000);
    });
    await expectLedgerSnapshot(approved.id, [
      { type: "DEPOSIT_HELD", amountVnd: 10_000_000 },
    ]);

    // Sau 49h tự động RELEASE -> CLOSED + NTF-009
    await db.$transaction(async (tx) => {
      await settleDueDeposits({
        now: new Date(returnedAtMs + 49 * 60 * 60 * 1000),
        tx,
      });
      const at49h = await listUserDepositHistory({ id: renterId, role: "RENTER" }, tx);
      const current = at49h.find((b) => b.bookingId === approved.id);
      expect(current?.balanceVnd).toBe(0);
      expect(current?.entries.some((e) => e.type === "RELEASE")).toBe(true);
    });
    await expectLedgerSnapshot(approved.id, [
      { type: "DEPOSIT_HELD", amountVnd: 10_000_000 },
      { type: "RELEASE", amountVnd: 10_000_000 },
    ]);

    const closed = await db.booking.findUniqueOrThrow({
      where: { id: approved.id },
    });
    expect(closed.status).toBe("CLOSED");
  });

  it("AC-010-02 & AC-011-02: chặn khi biên bản thiếu mục/thiếu ảnh/NOT_OK thiếu ghi chú bằng ERR-USR-013", async () => {
    const approved = await createApprovedBooking("2030-07-05", "2030-07-06");

    // Thiếu ảnh ở PICKUP -> ERR-USR-013, không lưu biên bản, giữ nguyên APPROVED
    const missingPhoto = await confirmBookingPickup(
      { id: renterId, role: "RENTER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:20:00.000Z",
        entries: buildValidEntries({ firstPhotoUrl: null }),
      },
      { db, now: CAPTURE_TIME },
    ).catch((e: unknown) => e);
    expect((missingPhoto as AppError).code).toBe("ERR-USR-013");

    const stillApproved = await db.booking.findUniqueOrThrow({
      where: { id: approved.id },
    });
    expect(stillApproved.status).toBe("APPROVED");
    expect(
      await db.conditionReport.count({ where: { bookingId: approved.id } }),
    ).toBe(0);

    // Hoàn tất PICKUP hợp lệ
    await confirmBookingPickup(
      { id: renterId, role: "RENTER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:20:00.000Z",
        entries: await registerPhotos(renterId, approved.id, "PICKUP", buildValidEntries()),
      },
      { db, now: CAPTURE_TIME },
    );

    // RETURN có NOT_OK nhưng thiếu ghi chú -> ERR-USR-013, giữ nguyên PICKED_UP
    const invalidReturn = await confirmBookingReturn(
      { id: ownerId, role: "OWNER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:25:00.000Z",
        entries: buildValidEntries({ firstState: "NOT_OK", firstNote: "   " }),
      },
      { db, now: CAPTURE_TIME },
    ).catch((e: unknown) => e);
    expect((invalidReturn as AppError).code).toBe("ERR-USR-013");

    const stillPickedUp = await db.booking.findUniqueOrThrow({
      where: { id: approved.id },
    });
    expect(stillPickedUp.status).toBe("PICKED_UP");
    expect(
      await db.conditionReport.count({
        where: { bookingId: approved.id, phase: "RETURN" },
      }),
    ).toBe(0);
  });

  it("AC-010-03 & AC-011-03: chặn sai trạng thái (ERR-USR-016 / ERR-USR-017)", async () => {
    // Booking mới ở trạng thái DEPOSIT_HELD (chưa APPROVED)
    const pending = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-10", endDate: "2030-07-11" },
      { db, todayUtc: TODAY },
    );

    const pickupBeforeApprove = await confirmBookingPickup(
      { id: renterId, role: "RENTER" },
      pending.id,
      {
        capturedAt: "2030-07-10T09:20:00.000Z",
        entries: buildValidEntries(),
      },
      { db, now: CAPTURE_TIME },
    ).catch((e: unknown) => e);
    expect((pickupBeforeApprove as AppError).code).toBe("ERR-USR-016");
    expect((pickupBeforeApprove as AppError).status).toBe(409);

    const approved = await approveBookingRequest(
      { id: ownerId, role: "OWNER" },
      pending.id,
      { db },
    );

    // Owner xác nhận trả khi đơn còn APPROVED (chưa PICKED_UP) -> ERR-USR-017
    const returnBeforePickup = await confirmBookingReturn(
      { id: ownerId, role: "OWNER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:25:00.000Z",
        entries: buildValidEntries(),
      },
      { db, now: CAPTURE_TIME },
    ).catch((e: unknown) => e);
    expect((returnBeforePickup as AppError).code).toBe("ERR-USR-017");
    expect((returnBeforePickup as AppError).status).toBe(409);
  });

  it("AC-010-05 & AC-011-06: chặn sai vai trò và người không sở hữu (ERR-USR-008)", async () => {
    const approved = await createApprovedBooking("2030-07-15", "2030-07-16");

    // Owner hoặc Renter khác xác nhận PICKUP -> ERR-USR-008
    for (const wrongActor of [
      { id: ownerId, role: "OWNER" as const },
      { id: otherRenterId, role: "RENTER" as const },
      { id: adminUserId, role: "ADMIN" as const },
    ]) {
      const err = await confirmBookingPickup(
        wrongActor,
        approved.id,
        {
          capturedAt: "2030-07-10T09:20:00.000Z",
          entries: buildValidEntries(),
        },
        { db, now: CAPTURE_TIME },
      ).catch((e: unknown) => e);
      expect((err as AppError).code).toBe("ERR-USR-008");
      expect((err as AppError).status).toBe(403);
    }

    // Renter đúng xác nhận PICKUP
    await confirmBookingPickup(
      { id: renterId, role: "RENTER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:20:00.000Z",
        entries: await registerPhotos(renterId, approved.id, "PICKUP", buildValidEntries()),
      },
      { db, now: CAPTURE_TIME },
    );

    // Renter hoặc Owner khác hoặc Admin xác nhận RETURN -> ERR-USR-008
    for (const wrongActor of [
      { id: renterId, role: "RENTER" as const },
      { id: otherOwnerId, role: "OWNER" as const },
      { id: adminUserId, role: "ADMIN" as const },
    ]) {
      const err = await confirmBookingReturn(
        wrongActor,
        approved.id,
        {
          capturedAt: "2030-07-10T09:25:00.000Z",
          entries: buildValidEntries(),
        },
        { db, now: CAPTURE_TIME },
      ).catch((e: unknown) => e);
      expect((err as AppError).code).toBe("ERR-USR-008");
      expect((err as AppError).status).toBe(403);
    }

    // Người ngoài xem handover detail -> ERR-USR-008; Admin xem được ở chế độ chỉ đọc
    const outsiderRead = await getBookingHandoverDetail(
      { id: otherRenterId, role: "RENTER" },
      approved.id,
      { db },
    ).catch((e: unknown) => e);
    expect((outsiderRead as AppError).code).toBe("ERR-USR-008");

    const adminRead = await getBookingHandoverDetail(
      { id: adminUserId, role: "ADMIN" },
      approved.id,
      { db },
    );
    expect(adminRead.canSubmitPickup).toBe(false);
    expect(adminRead.canSubmitReturn).toBe(false);
    expect(adminRead.pickupReport).not.toBeNull();
  });

  it("AC-010-04 & AC-011-04: ghi nhận lỗi có sẵn (PICKUP NOT_OK) và hư hỏng mới (RETURN NOT_OK) để phân xử", async () => {
    const approved = await createApprovedBooking("2030-07-20", "2030-07-21");

    await confirmBookingPickup(
      { id: renterId, role: "RENTER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:20:00.000Z",
        entries: await registerPhotos(renterId, approved.id, "PICKUP", buildValidEntries({
          firstState: "NOT_OK",
          firstNote: "Có vết xước nhỏ ở góc trái khi nhận",
        })),
      },
      { db, now: CAPTURE_TIME },
    );

    await confirmBookingReturn(
      { id: ownerId, role: "OWNER" },
      approved.id,
      {
        capturedAt: "2030-07-10T09:25:00.000Z",
        entries: await registerPhotos(ownerId, approved.id, "RETURN", buildValidEntries({
          firstState: "NOT_OK",
          firstNote: "Nứt mặt kính bảo vệ cảm biến khi trả",
        })),
      },
      { db, now: CAPTURE_TIME },
    );

    const claim = await db.damageClaim.create({
      data: {
        bookingId: approved.id,
        openedById: ownerId,
        reason: "Nứt mặt kính cảm biến sau khi thuê",
        amountRequestedVnd: 2_000_000,
      },
    });

    const pendingDetail = await getClaimDetail(
      { id: adminUserId, role: "ADMIN" },
      String(claim.id),
      db,
    );
    expect(pendingDetail?.booking.conditionReports).toHaveLength(2);
    expect(pendingDetail?.capturedAtByPhase).toEqual({
      PICKUP: "2030-07-10T09:20:00.000Z",
      RETURN: "2030-07-10T09:25:00.000Z",
    });
    expect(pendingDetail?.booking.conditionReports[0].phase).toBe("PICKUP");
    expect(pendingDetail?.booking.conditionReports[1].phase).toBe("RETURN");
    expect(
      pendingDetail?.booking.conditionReports[1].entries[0].note,
    ).toBe("Nứt mặt kính bảo vệ cảm biến khi trả");
  });

  it("tương tranh: hai yêu cầu PICKUP đồng thời chỉ có đúng một yêu cầu thành công", async () => {
    const approved = await createApprovedBooking("2030-07-25", "2030-07-26");

    const payload = {
      capturedAt: "2030-07-10T09:20:00.000Z",
      entries: await registerPhotos(renterId, approved.id, "PICKUP", buildValidEntries()),
    };

    const results = await Promise.allSettled([
      confirmBookingPickup({ id: renterId, role: "RENTER" }, approved.id, payload, {
        db,
        now: CAPTURE_TIME,
      }),
      confirmBookingPickup({ id: renterId, role: "RENTER" }, approved.id, payload, {
        db,
        now: CAPTURE_TIME,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(
      await db.conditionReport.count({
        where: { bookingId: approved.id, phase: "PICKUP" },
      }),
    ).toBe(1);
  });
});
