import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeDeposit } from "../src/features/deposits/rules";
import { AppError } from "../src/server/errors";
import { suspendItemListing } from "../src/server/services/admin-item.service";
import { lockUserAccount } from "../src/server/services/admin-user.service";
import {
  approveBookingRequest,
  createBookingRequest,
  rejectBookingRequest,
} from "../src/server/services/booking.service";
import {
  confirmBookingPickup,
  confirmBookingReturn,
  getBookingHandoverDetail,
} from "../src/server/services/condition-report.service";
import { itemService } from "../src/server/services/item.service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

/**
 * E4-F4-T1 (#287): chạy đồng thời trên PostgreSQL thật các thao tác sửa / lưu trữ tin của Owner
 * với đặt thuê, Admin đình chỉ tin và Admin khóa tài khoản, rồi đọc lại các dòng dữ liệu.
 * Mỗi kịch bản dùng tin riêng để kết quả không phụ thuộc thứ tự chạy.
 */
const schema = `e4_f4_t1_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-09-01";
const CAPTURE_NOW = new Date("2030-09-05T10:00:00.000Z");
const OLD_PRICE = 400_000;
const OLD_REPLACEMENT = 20_000_000;

let adminConn: PrismaClient;
let db: PrismaClient;
let adminId: number;
let ownerId: number;
let renterId: number;
let categoryId: number;
let checklistItemId: number;

const admin = () => ({ id: adminId, role: "ADMIN" as const });
const ownerSession = (id = ownerId) => ({ user: { id: String(id), role: "OWNER" as const } });

function utcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

async function createItem(title: string, dates: readonly string[], itemOwnerId = ownerId) {
  const item = await db.item.create({
    data: {
      ownerId: itemOwnerId,
      categoryId,
      title,
      replacementValueVnd: OLD_REPLACEMENT,
      status: "ACTIVE",
      photos: { create: [{ url: "/images/camera.jpg", isBaseline: true }] },
      rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: OLD_PRICE }] },
      depositPolicy: { create: { percent: 30 } },
    },
  });
  await db.calendarDay.createMany({
    data: dates.map((d) => ({ itemId: item.id, date: utcDate(d), kind: "FREE" as const })),
  });
  return item.id;
}

function book(itemId: number, startDate: string, endDate: string) {
  return createBookingRequest(
    { id: renterId, role: "RENTER" },
    { itemId, startDate, endDate },
    { db, todayUtc: TODAY },
  );
}

/** Biên bản có ảnh chờ hợp lệ (#281) của đúng người thao tác, lượt thuê và giai đoạn. */
async function reportPayload(uploaderId: number, bookingId: number, phase: "PICKUP" | "RETURN") {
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
    note: "Nguyên vẹn",
    entries: [{ checklistItemId, state: "OK" as const, note: null, photoUrl: `/api/uploads/condition-photos/${filename}` }],
  };
}

function expectAppError(result: PromiseSettledResult<unknown>, codes: readonly string[]) {
  expect(result.status).toBe("rejected");
  if (result.status === "rejected") {
    expect(result.reason).toBeInstanceOf(AppError);
    expect(codes).toContain((result.reason as AppError).code);
  }
}

/** Dữ liệu một lượt thuê cần giữ nguyên khi Owner thao tác trên tin. */
async function bookingRows(bookingId: number) {
  const booking = await db.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: { status: true, totalVnd: true, depositVnd: true, startDate: true, endDate: true },
  });
  const calendar = await db.calendarDay.findMany({
    where: { bookingId },
    orderBy: { date: "asc" },
    select: { date: true, kind: true, bookingId: true },
  });
  const ledger = await db.depositLedger.findMany({
    where: { bookingId },
    orderBy: { id: "asc" },
    select: { type: true, amountVnd: true },
  });
  return { booking, calendar, ledger };
}

async function itemRow(itemId: number) {
  return db.item.findUniqueOrThrow({
    where: { id: itemId },
    select: { status: true, title: true, replacementValueVnd: true, updatedAt: true },
  });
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
  const users = await Promise.all(
    (["ADMIN", "OWNER", "RENTER"] as const).map((role) =>
      db.user.create({
        data: {
          email: `${role.toLowerCase()}@item-race.test`,
          passwordHash: "unused",
          fullName: `${role} Item Race`,
          role,
        },
      }),
    ),
  );
  [adminId, ownerId, renterId] = users.map((u) => u.id);

  const category = await db.category.create({
    data: {
      name: "Máy ảnh Item Race",
      checklistItems: { create: [{ label: "Thân máy không trầy xước", required: true }] },
    },
    include: { checklistItems: true },
  });
  categoryId = category.id;
  checklistItemId = category.checklistItems[0].id;
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (adminConn) {
    await adminConn.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminConn.$disconnect();
  }
});

describe("E4-F4-T1 (#287): sửa và lưu trữ tin an toàn khi chạy đồng thời trên PostgreSQL", () => {
  it("K1: Owner lưu trữ tin ⟂ Renter đặt thuê — chỉ một bên thắng, không có tin ARCHIVED kèm lượt thuê đang chạy", async () => {
    for (let round = 0; round < 3; round += 1) {
      const itemId = await createItem(`K1 round ${round}`, ["2030-09-01", "2030-09-02"]);
      const [archive, booking] = await Promise.allSettled([
        itemService.updateItem(itemId, { status: "ARCHIVED" }, ownerSession(), { db }),
        book(itemId, "2030-09-01", "2030-09-02"),
      ]);

      const item = await itemRow(itemId);
      const bookings = await db.booking.findMany({ where: { itemId } });
      const calendar = await db.calendarDay.findMany({ where: { itemId }, orderBy: { date: "asc" } });

      if (archive.status === "fulfilled") {
        // Lưu trữ commit trước: đặt thuê bị chặn, không có dòng nào được ghi.
        expectAppError(booking, ["ERR-USR-004", "ERR-SYS-002"]);
        expect(item.status).toBe("ARCHIVED");
        expect(bookings).toHaveLength(0);
        expect(calendar.map((d) => [d.kind, d.bookingId])).toEqual([["FREE", null], ["FREE", null]]);
      } else {
        // Đặt thuê commit trước: lưu trữ bị chặn C1 (DEPOSIT_HELD).
        expectAppError(archive, ["ERR-USR-020"]);
        expect(booking.status).toBe("fulfilled");
        expect(item.status).toBe("ACTIVE");
        expect(bookings.map((b) => b.status)).toEqual(["DEPOSIT_HELD"]);
        expect(calendar.every((d) => d.kind === "BOOKED" && d.bookingId === bookings[0].id)).toBe(true);
      }
    }
  });

  it("K2: Owner sửa giá/ảnh/giá trị thay thế ⟂ Renter đặt thuê — snapshot nhất quán, sửa sau không chạm lượt thuê và ngày BOOKED", async () => {
    const itemId = await createItem("K2 Sony A7 IV", ["2030-09-03", "2030-09-04"]);
    const NEW_PRICE = 550_000;
    const NEW_REPLACEMENT = 30_000_000;

    const [edit, booking] = await Promise.allSettled([
      itemService.updateItem(
        itemId,
        {
          title: "K2 Sony A7 IV (đã sửa)",
          replacementValueVnd: NEW_REPLACEMENT,
          rateTiers: [{ minDays: 1, maxDays: null, pricePerDayVnd: NEW_PRICE }],
          photos: [{ url: "/images/camera-new.jpg", isBaseline: true }],
        },
        ownerSession(),
        { db },
      ),
      book(itemId, "2030-09-03", "2030-09-04"),
    ]);
    expect(edit.status).toBe("fulfilled");
    expect(booking.status).toBe("fulfilled");
    if (booking.status !== "fulfilled") return;

    // Tiền thuê và tiền cọc phải lấy từ CÙNG một phiên bản tin: toàn bộ giá cũ hoặc toàn bộ giá mới.
    const created = await bookingRows(booking.value.id);
    expect([
      [2 * OLD_PRICE, (OLD_REPLACEMENT * 30) / 100],
      [2 * NEW_PRICE, (NEW_REPLACEMENT * 30) / 100],
    ]).toContainEqual([created.booking.totalVnd, created.booking.depositVnd]);
    expect(created.booking.status).toBe("DEPOSIT_HELD");
    expect(created.calendar.map((d) => d.kind)).toEqual(["BOOKED", "BOOKED"]);
    expect(created.ledger).toEqual([{ type: "DEPOSIT_HELD", amountVnd: created.booking.depositVnd }]);

    // Sửa tiếp và thử lưu trữ khi lượt thuê còn DEPOSIT_HELD: lượt thuê, lịch và sổ cọc giữ nguyên.
    await itemService.updateItem(
      itemId,
      { replacementValueVnd: 40_000_000, rateTiers: [{ minDays: 1, maxDays: null, pricePerDayVnd: 700_000 }] },
      ownerSession(),
      { db },
    );
    await expect(
      itemService.updateItem(itemId, { status: "ARCHIVED" }, ownerSession(), { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-020", status: 409 });

    expect(await bookingRows(booking.value.id)).toEqual(created);
    expect((await itemRow(itemId)).status).toBe("ACTIVE");
  });

  it("K3: Owner lưu trữ tin ⟂ Admin đình chỉ tin — đúng một bên thắng, Owner không ghi đè SUSPENDED", async () => {
    for (let round = 0; round < 3; round += 1) {
      const itemId = await createItem(`K3 round ${round}`, ["2030-09-06"]);
      const [archive, suspend] = await Promise.allSettled([
        itemService.updateItem(itemId, { status: "ARCHIVED" }, ownerSession(), { db }),
        suspendItemListing(admin(), itemId, { reason: "Đình chỉ tin đồng thời khi chủ đồ lưu trữ" }, { db }),
      ]);
      const item = await itemRow(itemId);
      const suspendAudits = await db.auditLog.count({
        where: { entity: "Item", entityId: String(itemId), action: "item.suspend" },
      });

      if (suspend.status === "fulfilled") {
        expectAppError(archive, ["ERR-USR-008"]);
        expect(item.status).toBe("SUSPENDED");
        expect(suspendAudits).toBe(1);
      } else {
        // Tin đã ARCHIVED trước: Admin nhận xung đột (H5 còn chờ quyết định), không ghi AuditLog.
        expectAppError(suspend, ["ERR-SYS-002"]);
        expect(archive.status).toBe("fulfilled");
        expect(item.status).toBe("ARCHIVED");
        expect(suspendAudits).toBe(0);
      }
    }
  });

  it("K4: Owner sửa tiêu đề + mở lại ⟂ Admin đình chỉ tin — kết quả cuối luôn SUSPENDED", async () => {
    const itemId = await createItem("K4 Fujifilm X-T5", ["2030-09-07"]);
    const [edit, suspend] = await Promise.allSettled([
      itemService.updateItem(
        itemId,
        { status: "ACTIVE", title: "K4 Fujifilm X-T5 (đã sửa)" },
        ownerSession(),
        { db },
      ),
      suspendItemListing(admin(), itemId, { reason: "Đình chỉ tin đồng thời khi chủ đồ sửa tin" }, { db }),
    ]);

    expect(suspend.status).toBe("fulfilled");
    const item = await itemRow(itemId);
    expect(item.status).toBe("SUSPENDED");
    if (edit.status === "fulfilled") {
      expect(item.title).toBe("K4 Fujifilm X-T5 (đã sửa)");
    } else {
      expectAppError(edit, ["ERR-USR-008"]);
      expect(item.title).toBe("K4 Fujifilm X-T5");
    }

    // Sau đó Owner tự mở lại / sửa / lưu trữ đều bị từ chối, dòng Item không đổi.
    for (const patch of [{ status: "ACTIVE" as const }, { status: "ARCHIVED" as const }, { title: "Tự bỏ đình chỉ" }]) {
      await expect(itemService.updateItem(itemId, patch, ownerSession(), { db })).rejects.toMatchObject({
        code: "ERR-USR-008",
      });
    }
    expect(await itemRow(itemId)).toEqual(item);
  });

  it("K5: Owner lưu trữ tin ⟂ Owner từ chối yêu cầu DEPOSIT_HELD — chỉ lưu trữ được khi lượt thuê đã CANCELLED", async () => {
    const itemId = await createItem("K5 DJI RS 4", ["2030-09-08", "2030-09-09"]);
    const created = await book(itemId, "2030-09-08", "2030-09-09");

    const [archive, reject] = await Promise.allSettled([
      itemService.updateItem(itemId, { status: "ARCHIVED" }, ownerSession(), { db }),
      rejectBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { reason: "Chủ đồ cần ẩn tin" }, { db }),
    ]);

    expect(reject.status).toBe("fulfilled");
    const rows = await bookingRows(created.id);
    expect(rows.booking.status).toBe("CANCELLED");
    expect(rows.calendar).toHaveLength(0);
    expect(summarizeDeposit(rows.ledger).balanceVnd).toBe(0);
    expect(
      await db.calendarDay.count({ where: { itemId, kind: "FREE", bookingId: null } }),
    ).toBe(2);

    const item = await itemRow(itemId);
    if (archive.status === "fulfilled") {
      expect(item.status).toBe("ARCHIVED");
    } else {
      expectAppError(archive, ["ERR-USR-020"]);
      expect(item.status).toBe("ACTIVE");
    }
  });

  it("K6: Owner lưu trữ tin ⟂ Admin khóa tài khoản Owner — tài khoản đã khóa không ghi được tin", async () => {
    const secondOwner = await db.user.create({
      data: { email: "owner2@item-race.test", passwordHash: "unused", fullName: "Owner 2", role: "OWNER" },
    });
    const itemId = await createItem("K6 Canon R6", ["2030-09-10"], secondOwner.id);

    const [archive, lock] = await Promise.allSettled([
      itemService.updateItem(itemId, { status: "ARCHIVED" }, ownerSession(secondOwner.id), { db }),
      lockUserAccount(admin(), secondOwner.id, { reason: "Khóa chủ đồ đồng thời khi đang lưu trữ tin" }, { db }),
    ]);

    expect(lock.status).toBe("fulfilled");
    expect((await db.user.findUniqueOrThrow({ where: { id: secondOwner.id } })).isActive).toBe(false);
    const item = await itemRow(itemId);
    if (archive.status === "fulfilled") {
      expect(item.status).toBe("ARCHIVED");
    } else {
      expectAppError(archive, ["ERR-USR-011"]);
      expect(item.status).toBe("ACTIVE");
    }

    // Sau khi khóa: mọi thao tác ghi của Owner bị từ chối, tin giữ nguyên.
    await expect(
      itemService.updateItem(itemId, { title: "Sửa khi đã bị khóa" }, ownerSession(secondOwner.id), { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-011" });
    expect(await itemRow(itemId)).toEqual(item);
  });

  it("Bảng c C1–C4, C9: lưu trữ bị chặn ở DEPOSIT_HELD/APPROVED/PICKED_UP mà không đổi dữ liệu, cho phép khi đã RETURNED", async () => {
    const itemId = await createItem("Bảng c Sony FX3", ["2030-09-03", "2030-09-04"]);
    const created = await book(itemId, "2030-09-03", "2030-09-04");
    const owner = { id: ownerId, role: "OWNER" as const };

    async function expectArchiveBlocked() {
      const before = { rows: await bookingRows(created.id), item: await itemRow(itemId) };
      await expect(
        itemService.updateItem(itemId, { status: "ARCHIVED" }, ownerSession(), { db }),
      ).rejects.toMatchObject({ code: "ERR-USR-020", status: 409 });
      expect({ rows: await bookingRows(created.id), item: await itemRow(itemId) }).toEqual(before);
    }

    await expectArchiveBlocked(); // C1 DEPOSIT_HELD
    await approveBookingRequest(owner, created.id, { db });
    await expectArchiveBlocked(); // C2 APPROVED
    await confirmBookingPickup({ id: renterId, role: "RENTER" }, created.id, await reportPayload(renterId, created.id, "PICKUP"), { db, now: CAPTURE_NOW });
    await expectArchiveBlocked(); // C3 PICKED_UP
    await confirmBookingReturn(owner, created.id, await reportPayload(ownerId, created.id, "RETURN"), { db, now: CAPTURE_NOW });

    // C4: RETURNED chưa quyết toán -> cho phép; lượt thuê và sổ cọc không đổi.
    const beforeArchive = await bookingRows(created.id);
    expect(beforeArchive.booking.status).toBe("RETURNED");
    await itemService.updateItem(itemId, { status: "ARCHIVED" }, ownerSession(), { db });
    expect((await itemRow(itemId)).status).toBe("ARCHIVED");
    expect(await bookingRows(created.id)).toEqual(beforeArchive);
    expect(summarizeDeposit(beforeArchive.ledger).balanceVnd).toBe(beforeArchive.booking.depositVnd);

    // C9: Owner mở lại tin ARCHIVED.
    await itemService.updateItem(itemId, { status: "ACTIVE" }, ownerSession(), { db });
    expect((await itemRow(itemId)).status).toBe("ACTIVE");
  });

  it("#291: sửa tin, bậc giá, mức cọc và đóng lịch bảo trì BLOCKED phân biệt với ngày chưa mở; chặn sửa ngày BOOKED và giữ nguyên snapshot", async () => {
    const itemId = await createItem("Sony A7 IV #291", [
      "2030-10-01",
      "2030-10-02",
      "2030-10-03",
      "2030-10-04",
    ]);
    // Đặt 2 ngày 2030-10-01..2030-10-02 (BOOKED)
    const created = await book(itemId, "2030-10-01", "2030-10-02");
    const beforeBooking = await bookingRows(created.id);

    // 1. Sửa tin hợp lệ + đóng lịch bảo trì 2030-10-03..2030-10-03 (từ FREE -> BLOCKED)
    //    và mở thêm ngày 2030-10-06 (chưa mở -> FREE), để trống 2030-10-05 (ngày chưa mở).
    const updated = await itemService.updateItem(
      itemId,
      {
        title: "Sony A7 IV đã cập nhật",
        condition: "Mới 97%, mới vệ sinh cảm biến",
        description: "Kèm 2 pin Z và sạc đôi",
        replacementValueVnd: 12_000_000,
        depositPercent: 40,
        rateTiers: [
          { minDays: 1, maxDays: 2, pricePerDayVnd: 350_000 },
          { minDays: 3, maxDays: null, pricePerDayVnd: 280_000 },
        ],
        photos: [
          { url: "https://example.com/a7iv-1.jpg", isBaseline: true },
          { url: "https://example.com/a7iv-2.jpg" },
        ],
        blockedRanges: [{ startDate: "2030-10-03", endDate: "2030-10-03" }],
        availabilityRanges: [{ startDate: "2030-10-06", endDate: "2030-10-06" }],
      },
      ownerSession(),
      { db },
    );

    expect(updated.title).toBe("Sony A7 IV đã cập nhật");
    expect(updated.condition).toBe("Mới 97%, mới vệ sinh cảm biến");
    expect(updated.depositPolicy?.percent).toBe(40);
    expect(updated.rateTiers).toHaveLength(2);
    expect(updated.photos).toHaveLength(2);

    const days = await db.calendarDay.findMany({
      where: { itemId },
      orderBy: { date: "asc" },
      select: { date: true, kind: true, bookingId: true },
    });
    const kindByDate = new Map(days.map((d) => [d.date.toISOString().slice(0, 10), d.kind]));
    expect(kindByDate.get("2030-10-01")).toBe("BOOKED");
    expect(kindByDate.get("2030-10-02")).toBe("BOOKED");
    expect(kindByDate.get("2030-10-03")).toBe("BLOCKED");
    expect(kindByDate.get("2030-10-04")).toBe("FREE");
    expect(kindByDate.has("2030-10-05")).toBe(false); // Ngày chưa mở không bị gắn BLOCKED
    expect(kindByDate.get("2030-10-06")).toBe("FREE");

    // Bản sao dữ liệu lúc đặt thuê giữ nguyên
    expect(await bookingRows(created.id)).toEqual(beforeBooking);

    // 2. Thử đóng lịch bảo trì đè lên ngày BOOKED (2030-10-02) kèm sửa tiêu đề -> bị chặn ERR-USR-001 và rollback toàn bộ
    await expect(
      itemService.updateItem(
        itemId,
        {
          title: "Không được lưu một phần",
          blockedRanges: [{ startDate: "2030-10-02", endDate: "2030-10-04" }],
        },
        ownerSession(),
        { db },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-001" });

    expect((await itemRow(itemId)).title).toBe("Sony A7 IV đã cập nhật");
    expect(
      (await db.calendarDay.findUniqueOrThrow({
        where: { itemId_date: { itemId, date: utcDate("2030-10-02") } },
      })).kind,
    ).toBe("BOOKED");
    expect(
      (await db.calendarDay.findUniqueOrThrow({
        where: { itemId_date: { itemId, date: utcDate("2030-10-04") } },
      })).kind,
    ).toBe("FREE");
  });
});
