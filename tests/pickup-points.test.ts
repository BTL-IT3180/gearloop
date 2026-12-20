import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../src/server/errors";
import { createBookingRequest } from "../src/server/services/booking.service";
import { getBookingHandoverDetail } from "../src/server/services/condition-report.service";
import { createOwnerItem, itemService } from "../src/server/services/item.service";
import { getPublicItemDetail } from "../src/server/services/public-item-service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e4_f4_t3_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-11-01";

let admin: PrismaClient;
let db: PrismaClient;
let adminId: number;
let ownerId: number;
let renterId: number;
let itemAId: number;
let itemBId: number;
let itemNoPointId: number;
let activePointAId: number;
let inactivePointAId: number;
let activePointBId: number;

function utcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  admin = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);
  const scopedUrl = url.toString();

  const migration = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: scopedUrl }, encoding: "utf8" },
  );
  if (migration.status !== 0) {
    throw new Error(`migrate deploy failed: ${migration.stderr || migration.stdout}`);
  }

  db = new PrismaClient({ datasources: { db: { url: scopedUrl } } });

  await db.policySetting.create({
    data: { key: "deposit_cap_percent", value: "50" },
  });

  const adminUser = await db.user.create({
    data: { email: "admin@pickup.test", passwordHash: "unused", fullName: "Admin", role: "ADMIN" },
  });
  const owner = await db.user.create({
    data: { email: "owner@pickup.test", passwordHash: "unused", fullName: "Owner", role: "OWNER" },
  });
  const renter = await db.user.create({
    data: { email: "renter@pickup.test", passwordHash: "unused", fullName: "Renter", role: "RENTER" },
  });
  adminId = adminUser.id;
  ownerId = owner.id;
  renterId = renter.id;

  const category = await db.category.create({
    data: {
      name: "Pickup Test Category",
      checklistItems: { create: [{ label: "Kiểm tra vỏ ngoài", required: true }] },
    },
  });

  const pointA = await db.pickupPoint.create({
    data: {
      name: "Cổng Parabol ĐHBK",
      publicAddress: "Số 1 Đại Cồ Việt",
      district: "Hai Bà Trưng",
      city: "Hà Nội",
      note: "Gặp ở sảnh bảo vệ",
      status: "ACTIVE",
      createdById: adminId,
    },
  });
  const pointAInactive = await db.pickupPoint.create({
    data: {
      name: "Điểm tạm ngừng",
      publicAddress: "99 Giải Phóng",
      district: "Hai Bà Trưng",
      city: "Hà Nội",
      status: "INACTIVE",
      createdById: adminId,
    },
  });
  const pointB = await db.pickupPoint.create({
    data: {
      name: "Sảnh A Vincom Bà Triệu",
      publicAddress: "191 Bà Triệu",
      district: "Hai Bà Trưng",
      city: "Hà Nội",
      status: "ACTIVE",
      createdById: adminId,
    },
  });
  activePointAId = pointA.id;
  inactivePointAId = pointAInactive.id;
  activePointBId = pointB.id;

  async function seedItem(title: string, pointIds: number[]) {
    const item = await db.item.create({
      data: {
        ownerId,
        categoryId: category.id,
        title,
        description: "Mô tả thiết bị",
        condition: "Tình trạng tốt",
        replacementValueVnd: 10_000_000,
        status: "ACTIVE",
        rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 200_000 }] },
        depositPolicy: { create: { percent: 30 } },
        pickupPoints: { create: pointIds.map((pickupPointId) => ({ pickupPointId })) },
        calendarDays: {
          create: ["2030-11-05", "2030-11-06", "2030-11-07", "2030-11-08"].map((d) => ({
            date: utcDate(d),
            kind: "FREE" as const,
          })),
        },
      },
    });
    return item.id;
  }

  itemAId = await seedItem("Sony A7 III", [activePointAId, inactivePointAId]);
  itemBId = await seedItem("Lều cắm trại", [activePointBId]);
  itemNoPointId = await seedItem("Tin chưa gắn điểm", []);
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (admin) {
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
});

describe("E4-F4-T3 (#289): Chọn và lưu điểm nhận đồ công khai (PickupPoint)", () => {
  it("chi tiết tin chỉ trả điểm ACTIVE gắn với chính tin đó và chỉ gồm trường công khai", async () => {
    const detail = await getPublicItemDetail(itemAId, db);
    expect(detail.pickupPoints).toEqual([
      {
        id: activePointAId,
        name: "Cổng Parabol ĐHBK",
        publicAddress: "Số 1 Đại Cồ Việt",
        area: "Hai Bà Trưng, Hà Nội",
        note: "Gặp ở sảnh bảo vệ",
      },
    ]);
    expect(Object.keys(detail.pickupPoints[0]).sort()).toEqual([
      "area",
      "id",
      "name",
      "note",
      "publicAddress",
    ]);
  });

  it("từ chối mã điểm thuộc tin khác, điểm INACTIVE hoặc thiếu điểm; không tạo Booking/HOLD/chiếm lịch", async () => {
    const cases = [
      { itemId: itemAId, pickupPointId: activePointBId }, // điểm của tin B
      { itemId: itemAId, pickupPointId: inactivePointAId }, // điểm INACTIVE
      { itemId: itemAId, pickupPointId: undefined }, // thiếu điểm trên tin có điểm
      { itemId: itemNoPointId, pickupPointId: undefined }, // tin chưa gắn điểm khi bắt buộc
    ];

    for (const c of cases) {
      const err = await createBookingRequest(
        { id: renterId, role: "RENTER" },
        {
          itemId: c.itemId,
          startDate: "2030-11-05",
          endDate: "2030-11-06",
          ...(c.pickupPointId !== undefined ? { pickupPointId: c.pickupPointId } : {}),
        },
        { db, todayUtc: TODAY, requirePickupPoint: true },
      ).catch((e) => e);

      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("ERR-USR-005");
      expect((err as AppError).status).toBe(400);
    }

    expect(await db.booking.count()).toBe(0);
    expect(await db.depositLedger.count()).toBe(0);
    expect(await db.calendarDay.count({ where: { itemId: itemAId, kind: "BOOKED" } })).toBe(0);
  });

  it("lưu snapshot công khai khi đặt hợp lệ; sửa/ngừng điểm gốc sau đó không đổi địa điểm bàn giao", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      {
        itemId: itemBId,
        startDate: "2030-11-05",
        endDate: "2030-11-06",
        pickupPointId: activePointBId,
      },
      { db, todayUtc: TODAY, requirePickupPoint: true },
    );

    expect(created.pickupPoint).toEqual({
      id: activePointBId,
      name: "Sảnh A Vincom Bà Triệu",
      address: "191 Bà Triệu",
      area: "Hai Bà Trưng, Hà Nội",
    });

    // Admin đổi tên và chuyển INACTIVE điểm gốc sau khi đặt
    await db.pickupPoint.update({
      where: { id: activePointBId },
      data: { name: "Tên đã bị sửa sau đặt", publicAddress: "Địa chỉ mới", status: "INACTIVE" },
    });

    // Trang bàn giao vẫn đọc snapshot cũ từ Booking
    const handover = await getBookingHandoverDetail(
      { id: renterId, role: "RENTER" },
      String(created.id),
      { db },
    );
    expect(handover.booking.pickupPoint).toEqual({
      name: "Sảnh A Vincom Bà Triệu",
      address: "191 Bà Triệu",
      area: "Hai Bà Trưng, Hà Nội",
    });

    // Đặt mới bằng điểm vừa chuyển INACTIVE phải bị từ chối
    await expect(
      createBookingRequest(
        { id: renterId, role: "RENTER" },
        {
          itemId: itemBId,
          startDate: "2030-11-07",
          endDate: "2030-11-08",
          pickupPointId: activePointBId,
        },
        { db, todayUtc: TODAY, requirePickupPoint: true },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });
  });

  it("createOwnerItem gắn pickupPointIds (hoặc tự gắn điểm ACTIVE mặc định) và itemService.updateItem cập nhật an toàn", async () => {
    const category = await db.category.findFirstOrThrow({ select: { id: true } });

    // Từ chối khi truyền điểm INACTIVE lúc tạo tin
    await expect(
      createOwnerItem(
        { id: ownerId, role: "OWNER" },
        {
          title: "Item với điểm ngừng hoạt động",
          description: "Mô tả hợp lệ",
          condition: "Mới 95%",
          categoryId: category.id,
          replacementValueVnd: 5_000_000,
          pricePerDayVnd: 200_000,
          depositPercent: 30,
          photoUrls: ["/images/camera.jpg"],
          availabilityRanges: [{ startDate: "2030-12-01", endDate: "2030-12-03" }],
          pickupPointIds: [inactivePointAId],
        },
        { db },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });

    // Khi bỏ qua pickupPointIds, service tự gắn điểm ACTIVE đầu tiên để tin tạo xong đặt thuê được ngay
    const createdAuto = await createOwnerItem(
      { id: ownerId, role: "OWNER" },
      {
        title: "Item tự gắn điểm nhận đồ",
        description: "Mô tả hợp lệ",
        condition: "Mới 98%",
        categoryId: category.id,
        replacementValueVnd: 5_000_000,
        pricePerDayVnd: 200_000,
        depositPercent: 30,
        photoUrls: ["/images/camera.jpg"],
        availabilityRanges: [{ startDate: "2030-12-01", endDate: "2030-12-03" }],
      },
      { db },
    );

    const detailAuto = await getPublicItemDetail(createdAuto.id, db);
    expect(detailAuto?.pickupPoints.length).toBeGreaterThanOrEqual(1);
    const autoPointId = detailAuto!.pickupPoints[0].id;

    const booking = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      {
        itemId: createdAuto.id,
        startDate: "2030-12-01",
        endDate: "2030-12-02",
        pickupPointId: autoPointId,
      },
      { db, todayUtc: TODAY, requirePickupPoint: true },
    );
    expect(booking.pickupPoint?.id).toBe(autoPointId);

    // updateItem từ chối điểm INACTIVE và cập nhật thành công khi truyền điểm ACTIVE
    await expect(
      itemService.updateItem(
        createdAuto.id,
        { pickupPointIds: [inactivePointAId] },
        { user: { id: String(ownerId), role: "OWNER", email: "owner@pickup.test" } },
        { db },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });

    await itemService.updateItem(
      createdAuto.id,
      { pickupPointIds: [activePointAId] },
      { user: { id: String(ownerId), role: "OWNER", email: "owner@pickup.test" } },
      { db },
    );
    const updatedDetail = await getPublicItemDetail(createdAuto.id, db);
    expect(updatedDetail?.pickupPoints.map((point) => point.id)).toEqual([activePointAId]);
  });
});
