import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../src/server/errors";
import {
  approveBookingRequest,
  createBookingRequest,
} from "../src/server/services/booking.service";
import {
  confirmBookingPickup,
  confirmBookingReturn,
  getBookingHandoverDetail,
} from "../src/server/services/condition-report.service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

/**
 * E4-F3-T3 (#283): biên bản tình trạng (ConditionReport + ConditionReportEntry) chỉ được thêm mới.
 * Chạy trên PostgreSQL thật (schema riêng) để chứng minh trigger chặn UPDATE/DELETE/TRUNCATE,
 * kể cả khi chạy đồng thời với một lượt thêm biên bản hợp lệ.
 */
const schema = `e4_f3_t3_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-10-01";
const CAPTURE_NOW = new Date("2030-10-05T10:00:00.000Z");

let adminConn: PrismaClient;
let db: PrismaClient;
let ownerId: number;
let renterId: number;
let checklistItemId: number;
let itemId: number;

const owner = () => ({ id: ownerId, role: "OWNER" as const });
const renter = () => ({ id: renterId, role: "RENTER" as const });

async function phaseOtc(bookingId: number, phase: "PICKUP" | "RETURN") {
  const detail = await getBookingHandoverDetail(
    phase === "PICKUP" ? owner() : renter(),
    bookingId,
    { db },
  );
  return phase === "PICKUP"
    ? detail.handoverOtc.pickup.counterpartyCode
    : detail.handoverOtc.return.counterpartyCode;
}

function reportPayload(
  note: string,
  photoUrl: string,
  state: "OK" | "NOT_OK" = "OK",
  otcCode?: string | null,
) {
  return {
    otcCode,
    capturedAt: "2030-10-05T09:50:00.000Z",
    note,
    entries: [{ checklistItemId, state, note: state === "NOT_OK" ? "Trầy vỏ máy" : null, photoUrl }],
  };
}

/** Ảnh chờ hợp lệ (#281) của đúng người thao tác, lượt thuê và giai đoạn; trả về URL dùng trong biên bản. */
async function pendingPhoto(uploaderId: number, bookingId: number, phase: "PICKUP" | "RETURN") {
  const filename = `${randomUUID()}.jpg`;
  await db.conditionPhotoUpload.create({
    data: {
      filename,
      uploaderId,
      bookingId,
      phase,
      mimeType: "image/jpeg",
      sizeBytes: 1024,
      capturedAt: CAPTURE_NOW,
      expiresAt: new Date(CAPTURE_NOW.getTime() + 24 * 60 * 60 * 1000),
    },
  });
  return `/api/uploads/condition-photos/${filename}`;
}

/** Booking đã nhận đồ (PICKED_UP) kèm đúng một biên bản PICKUP có ảnh đã gắn. */
async function pickedUpBooking(startDate: string, endDate: string) {
  const created = await createBookingRequest(renter(), { itemId, startDate, endDate }, { db, todayUtc: TODAY });
  await approveBookingRequest(owner(), created.id, { db });
  const pickupPhoto = await pendingPhoto(renterId, created.id, "PICKUP");
  const pickupOtc = await phaseOtc(created.id, "PICKUP");
  await confirmBookingPickup(renter(), created.id, reportPayload("Nhận đồ nguyên vẹn", pickupPhoto, "OK", pickupOtc), {
    db,
    now: CAPTURE_NOW,
  });
  const report = await db.conditionReport.findUniqueOrThrow({
    where: { bookingId_phase: { bookingId: created.id, phase: "PICKUP" } },
    include: { entries: true },
  });
  const upload = await db.conditionPhotoUpload.findFirstOrThrow({ where: { attachedReportId: report.id } });
  return { bookingId: created.id, reportId: report.id, entryId: report.entries[0].id, uploadId: upload.id, pickupPhoto };
}

/** Nội dung dòng PostgreSQL dạng văn bản (so sánh đến từng byte). */
async function rowText(table: "ConditionReport" | "ConditionReportEntry" | "ConditionPhotoUpload", id: number) {
  const rows = await db.$queryRawUnsafe<{ row: string }[]>(
    `SELECT t::text AS row FROM "${table}" AS t WHERE t.id = $1`,
    id,
  );
  return rows.map((r) => r.row);
}

async function expectHistoryViolation(write: Promise<unknown>) {
  const error = await write.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error, "thao tác phải bị PostgreSQL từ chối").not.toBeNull();
  const detail = `${String((error as Error).message)} ${JSON.stringify((error as { meta?: unknown }).meta ?? {})}`;
  expect(detail).toContain("23514");
  expect(detail).toMatch(/(ConditionReport(Entry)?|ConditionPhotoUpload( \d+)?) is append-only/);
}

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  adminConn = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await adminConn.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);

  const migration = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: url.toString() }, encoding: "utf8" },
  );
  if (migration.status !== 0) {
    throw new Error(`Cannot deploy migrations to isolated test schema: ${migration.stderr}`);
  }

  db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await db.policySetting.createMany({
    data: [
      { key: "deposit_cap_percent", value: "50" },
      { key: "claim_window_hours", value: "48" },
    ],
  });
  const [ownerUser, renterUser] = await Promise.all(
    (["OWNER", "RENTER"] as const).map((role) =>
      db.user.create({
        data: { email: `${role.toLowerCase()}@report-history.test`, passwordHash: "unused", fullName: role, role },
      }),
    ),
  );
  ownerId = ownerUser.id;
  renterId = renterUser.id;

  const category = await db.category.create({
    data: {
      name: "Máy ảnh Report History",
      checklistItems: { create: [{ label: "Thân máy không trầy xước", required: true }] },
    },
    include: { checklistItems: true },
  });
  checklistItemId = category.checklistItems[0].id;

  const item = await db.item.create({
    data: {
      ownerId,
      categoryId: category.id,
      title: "Sony A7 IV Report History",
      replacementValueVnd: 20_000_000,
      rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 400_000 }] },
      depositPolicy: { create: { percent: 30 } },
    },
  });
  itemId = item.id;
  await db.calendarDay.createMany({
    data: ["2030-10-01", "2030-10-02", "2030-10-03", "2030-10-04", "2030-10-05", "2030-10-06", "2030-10-07", "2030-10-08"].map((d) => ({
      itemId,
      date: new Date(`${d}T00:00:00.000Z`),
      kind: "FREE" as const,
    })),
  });
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (adminConn) {
    await adminConn.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminConn.$disconnect();
  }
});

describe("E4-F3-T3 (#283): biên bản tình trạng chỉ được thêm mới (PostgreSQL)", () => {
  it("UPDATE / DELETE / TRUNCATE trên biên bản, mục chi tiết và ảnh đã gắn đều thất bại; dòng cũ giữ nguyên từng byte", async () => {
    const { bookingId, reportId, entryId, uploadId, pickupPhoto } = await pickedUpBooking("2030-10-01", "2030-10-02");
    const before = {
      report: await rowText("ConditionReport", reportId),
      entry: await rowText("ConditionReportEntry", entryId),
      upload: await rowText("ConditionPhotoUpload", uploadId),
    };
    expect(before.report).toHaveLength(1);
    expect(before.entry).toHaveLength(1);

    const forbiddenWrites: Array<() => Promise<unknown>> = [
      // Qua Prisma (lỗi ở tầng nghiệp vụ)
      () => db.conditionReport.update({ where: { id: reportId }, data: { note: "Sửa ghi chú sau khi ký" } }),
      () => db.conditionReportEntry.update({ where: { id: entryId }, data: { note: "Sửa ghi chú mục" } }),
      () => db.conditionReportEntry.update({ where: { id: entryId }, data: { photoUrl: "/api/uploads/condition-photos/swapped.jpg" } }),
      () => db.conditionReportEntry.update({ where: { id: entryId }, data: { state: "NOT_OK" } }),
      () => db.conditionReportEntry.deleteMany({ where: { reportId } }),
      () => db.conditionPhotoUpload.update({ where: { id: uploadId }, data: { attachedReportId: null } }),
      () => db.conditionPhotoUpload.delete({ where: { id: uploadId } }),
      // SQL trực tiếp
      () => db.$executeRawUnsafe(`UPDATE "ConditionReport" SET note = 'sql' WHERE id = $1`, reportId),
      () => db.$executeRawUnsafe(`UPDATE "ConditionReportEntry" SET "photoUrl" = NULL WHERE id = $1`, entryId),
      () => db.$executeRawUnsafe(`DELETE FROM "ConditionReportEntry" WHERE id = $1`, entryId),
      () => db.$executeRawUnsafe(`DELETE FROM "ConditionReport" WHERE id = $1`, reportId),
      // CASCADE để vượt qua kiểm tra khóa ngoại của TRUNCATE và chạm tới trigger.
      () => db.$executeRawUnsafe(`TRUNCATE "ConditionReportEntry" CASCADE`),
      () => db.$executeRawUnsafe(`TRUNCATE "ConditionReport" CASCADE`),
      () => db.$executeRawUnsafe(`TRUNCATE "ConditionPhotoUpload"`),
    ];
    for (const write of forbiddenWrites) {
      await expectHistoryViolation(write());
    }

    expect(await rowText("ConditionReport", reportId)).toEqual(before.report);
    expect(await rowText("ConditionReportEntry", entryId)).toEqual(before.entry);
    expect(await rowText("ConditionPhotoUpload", uploadId)).toEqual(before.upload);

    // Giao diện đọc (getBookingHandoverDetail) vẫn trả biên bản gốc.
    const detail = await getBookingHandoverDetail(owner(), bookingId, { db });
    expect(detail.pickupReport).toMatchObject({
      id: reportId,
      note: "Nhận đồ nguyên vẹn",
      entries: [{ id: entryId, state: "OK", note: null, photoUrl: pickupPhoto }],
    });
  });

  it("thao tác bị cấm qua nghiệp vụ trả 409, không phải 500; liên kết ảnh không hợp lệ không để lại nửa biên bản", async () => {
    const { bookingId, reportId, entryId } = await pickedUpBooking("2030-10-03", "2030-10-04");
    const before = await rowText("ConditionReportEntry", entryId);

    // Gửi lại biên bản nhận đồ -> 409 ERR-USR-016, biên bản cũ không đổi.
    await expect(
      confirmBookingPickup(
        renter(),
        bookingId,
        reportPayload("Ghi đè biên bản nhận", await pendingPhoto(renterId, bookingId, "PICKUP")),
        { db, now: CAPTURE_NOW },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-016", status: 409 });

    // Biên bản trả có liên kết ảnh không hợp lệ -> 400 ERR-USR-013, không có dòng RETURN nào:
    // URL ngoài hệ thống, ảnh của lượt thuê khác và ảnh do người khác tải lên (bị từ chối sau khi đã INSERT
    // biên bản trong transaction, nên chứng minh không để lại nửa biên bản).
    const other = await createBookingRequest(
      renter(),
      { itemId, startDate: "2030-10-07", endDate: "2030-10-08" },
      { db, todayUtc: TODAY },
    );
    const invalidPhotos = [
      "//evil.example/photo.jpg",
      await pendingPhoto(ownerId, other.id, "RETURN"),
      await pendingPhoto(renterId, bookingId, "RETURN"),
    ];
    const returnOtc = await phaseOtc(bookingId, "RETURN");
    for (const photoUrl of invalidPhotos) {
      const returnError = await confirmBookingReturn(owner(), bookingId, reportPayload("Trả đồ", photoUrl, "OK", returnOtc), {
        db,
        now: CAPTURE_NOW,
      }).catch((e: unknown) => e);
      expect(returnError, photoUrl).toBeInstanceOf(AppError);
      expect(returnError, photoUrl).toMatchObject({ code: "ERR-USR-013", status: 400 });
    }
    expect(await db.conditionReport.count({ where: { bookingId, phase: "RETURN" } })).toBe(0);
    expect(await db.conditionPhotoUpload.count({ where: { bookingId, phase: "RETURN", attachedReportId: { not: null } } })).toBe(0);
    expect(
      await db.conditionReportEntry.count({ where: { report: { bookingId } } }),
    ).toBe(1);
    expect((await db.booking.findUniqueOrThrow({ where: { id: bookingId } })).status).toBe("PICKED_UP");

    expect(await rowText("ConditionReportEntry", entryId)).toEqual(before);
    expect(await db.conditionReport.count({ where: { id: reportId } })).toBe(1);
  });

  it("chạy đồng thời: thêm biên bản trả hợp lệ ⟂ sửa ghi chú và đổi liên kết ảnh của biên bản nhận", async () => {
    const { bookingId, reportId, entryId, uploadId } = await pickedUpBooking("2030-10-05", "2030-10-06");
    const before = {
      report: await rowText("ConditionReport", reportId),
      entry: await rowText("ConditionReportEntry", entryId),
      upload: await rowText("ConditionPhotoUpload", uploadId),
    };
    const returnPhoto = await pendingPhoto(ownerId, bookingId, "RETURN");
    const returnOtc = await phaseOtc(bookingId, "RETURN");

    const [insertResult, ...tamperResults] = await Promise.allSettled([
      confirmBookingReturn(owner(), bookingId, reportPayload("Trả đồ có vết trầy", returnPhoto, "NOT_OK", returnOtc), {
        db,
        now: CAPTURE_NOW,
      }),
      db.$executeRawUnsafe(`UPDATE "ConditionReport" SET note = 'đổi ghi chú' WHERE id = $1`, reportId),
      db.$executeRawUnsafe(
        `UPDATE "ConditionReportEntry" SET "photoUrl" = '/api/uploads/condition-photos/fake.jpg' WHERE id = $1`,
        entryId,
      ),
      db.conditionReportEntry.update({ where: { id: entryId }, data: { note: "Thêm ghi chú sau" } }),
      db.$executeRawUnsafe(`UPDATE "ConditionPhotoUpload" SET "attachedReportId" = NULL WHERE id = $1`, uploadId),
    ]);

    expect(insertResult.status).toBe("fulfilled");
    for (const result of tamperResults) {
      expect(result.status).toBe("rejected");
      if (result.status === "rejected") {
        await expectHistoryViolation(Promise.reject(result.reason));
      }
    }

    // Dòng cũ giữ nguyên, chỉ có đúng biên bản RETURN mới xuất hiện.
    expect(await rowText("ConditionReport", reportId)).toEqual(before.report);
    expect(await rowText("ConditionReportEntry", entryId)).toEqual(before.entry);
    expect(await rowText("ConditionPhotoUpload", uploadId)).toEqual(before.upload);
    const reports = await db.conditionReport.findMany({
      where: { bookingId },
      orderBy: { id: "asc" },
      include: { entries: true },
    });
    expect(reports.map((r) => r.phase)).toEqual(["PICKUP", "RETURN"]);
    expect(reports[1]).toMatchObject({
      note: "Trả đồ có vết trầy",
      entries: [{ checklistItemId, state: "NOT_OK", photoUrl: returnPhoto }],
    });
    expect((await db.booking.findUniqueOrThrow({ where: { id: bookingId } })).status).toBe("RETURNED");
  });
});
