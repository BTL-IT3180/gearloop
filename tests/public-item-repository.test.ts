/**
 * Kiểm thử kho tin công khai (public-item-repository) trên PostgreSQL thật.
 *
 * Suite tự dựng một schema dùng một lần (`public_item_<uuid>`), chạy `migrate deploy`
 * vào đúng schema đó rồi DROP SCHEMA CASCADE khi xong: không seed, không db:reset,
 * không đụng dữ liệu dùng chung. Không có DATABASE_URL hợp lệ thì cả suite skip êm.
 */
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
// Chỉ là kiểu: module repository nạp động ở beforeAll (xem chú thích trong suite).
import type * as PublicItemRepository from "../src/server/repositories/public-item-repository";

// ── Chốt skip: chỉ chạy khi DATABASE_URL trỏ đúng database kiểm thử trên máy ──
const testDatabaseUrl = (() => {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (url.pathname !== "/gearloop_test") return null;
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
})();

const canRun = testDatabaseUrl !== null;
if (!canRun) {
  console.log(
    "Bỏ qua suite public-item-repository: không có DATABASE_URL trỏ tới database "
      + "gearloop_test trên localhost/127.0.0.1 nên không mở được PostgreSQL kiểm thử.",
  );
}

const suite: (name: string, factory: () => void) => void = canRun
  ? (name, factory) => describe(name, factory)
  : (name, factory) => describe.skip(name, factory);

// ── Ngày UTC dạng YYYY-MM-DD, cùng quy tắc với repository ──
const utcDay = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const isoDay = (value: Date) => value.toISOString().slice(0, 10);
// Dịch mốc ngày theo UTC; `@db.Date` chỉ giữ ngày nên mọi phép tính phải ở múi UTC.
const shiftIsoDay = (iso: string, days: number) => {
  const shifted = utcDay(iso);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return isoDay(shifted);
};
// Từ khóa "  máy ảnh " cố ý giữ khoảng trắng hai đầu: repository chỉ contains, việc
// trim thuộc lớp validation (item-search.ts) nên fixture phải mang nguyên chuỗi này.
const paddedCameraKeyword = "  máy ảnh ";

type Fixture = {
  today: string;
  bookedDay: string;
  ownerActive: { id: number; fullName: string };
  ownerSecond: { id: number; fullName: string };
  ownerLocked: { id: number; fullName: string };
  renter: { id: number };
  cameraCategory: { id: number; name: string };
  campingCategory: { id: number; name: string };
  toolsCategory: { id: number; name: string };
  items: { a: number; b: number; c: number; d: number; e: number };
};

suite("Kho tin công khai (public-item-repository)", () => {
  const schema = `public_item_${randomUUID().replaceAll("-", "")}`;
  let admin: PrismaClient;
  let db: PrismaClient;
  let sharedClient: PrismaClient | undefined;
  let repository!: typeof PublicItemRepository;
  let fixture: Fixture;
  let previousDatabaseUrl: string | undefined;

  beforeAll(async () => {
    const url = testDatabaseUrl;
    // Suite bị skip khi thiếu DATABASE_URL hợp lệ; hook của suite skip không chạy, nhưng
    // vẫn trả về êm thay vì throw để file test không bao giờ làm đỏ cả repo khi thiếu DB.
    if (url === null) return;
    admin = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    // Cả fixture lẫn singleton của ứng dụng đều trỏ vào schema kiểm thử này.
    const scoped = new URL(url.toString());
    scoped.searchParams.set("schema", schema);
    const scopedUrl = scoped.toString();
    const migration = spawnSync(
      process.execPath,
      ["node_modules/prisma/build/index.js", "migrate", "deploy"],
      { env: { ...process.env, DATABASE_URL: scopedUrl }, encoding: "utf8" },
    );
    if (migration.status !== 0) throw new Error("Không deploy được migration vào schema kiểm thử");
    db = new PrismaClient({ datasources: { db: { url: scopedUrl } } });
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = scopedUrl;
    // Repository đọc singleton src/server/db/client. Import tĩnh sẽ nạp module đó
    // ngay khi file test được collect, tức TRƯỚC khi DATABASE_URL được trỏ sang schema
    // kiểm thử, nên client sẽ kết nối nhầm database. Vì vậy phải nạp động sau khi trỏ env.
    sharedClient = (await import("../src/server/db/client")).prisma;
    repository = await import("../src/server/repositories/public-item-repository");
  }, 30_000);

  beforeEach(async () => {
    await clearRows();
    fixture = await createFixture();
  });

  afterAll(async () => {
    await db?.$disconnect();
    await sharedClient?.$disconnect();
    // Bỏ cache singleton để file khác không dùng lại client của schema sắp bị xóa.
    const globalWithPrisma = globalThis as unknown as { prisma?: PrismaClient };
    delete globalWithPrisma.prisma;
    if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
    if (admin) {
      await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.$disconnect();
    }
  }, 30_000);

  // Dọn từ bảng con lên bảng cha; schema kiểm thử chỉ chứa dữ liệu suite này tạo ra.
  const clearRows = async () => {
    await db.depositLedger.deleteMany();
    await db.conditionReportEntry.deleteMany();
    await db.conditionReport.deleteMany();
    await db.damageClaim.deleteMany();
    await db.review.deleteMany();
    await db.calendarDay.deleteMany();
    await db.booking.deleteMany();
    await db.itemPhoto.deleteMany();
    await db.rateTier.deleteMany();
    await db.depositPolicy.deleteMany();
    await db.item.deleteMany();
    await db.checklistTemplateItem.deleteMany();
    await db.category.deleteMany();
    await db.auditLog.deleteMany();
    await db.user.deleteMany();
  };

  const createFixture = async (): Promise<Fixture> => {
    // "Hôm nay" đo theo UTC lúc gọi, cùng quy tắc với todayUtc trong repository.
    const today = isoDay(new Date());
    const ownerActive = await db.user.create({ data: {
      email: "chu-dang-hoat-dong@public-item.test",
      passwordHash: "hash-gia-1",
      fullName: "Nguyễn Văn Chiến",
      role: "OWNER",
      isActive: true,
    } satisfies Prisma.UserUncheckedCreateInput });
    const ownerSecond = await db.user.create({ data: {
      email: "chu-thu-hai@public-item.test",
      passwordHash: "hash-gia-2",
      fullName: "Trần Thị Hương",
      role: "OWNER",
      isActive: true,
    } satisfies Prisma.UserUncheckedCreateInput });
    const ownerLocked = await db.user.create({ data: {
      email: "chu-bi-khoa@public-item.test",
      passwordHash: "hash-gia-3",
      fullName: "Lê Chủ Bị Khóa",
      role: "OWNER",
      isActive: false,
    } satisfies Prisma.UserUncheckedCreateInput });
    const renter = await db.user.create({ data: {
      email: "nguoi-thue@public-item.test",
      passwordHash: "hash-gia-4",
      fullName: "Phạm Người Thuê",
      role: "RENTER",
      isActive: true,
    } satisfies Prisma.UserUncheckedCreateInput });

    const cameraCategory = await db.category.create({ data: {
      name: "Máy ảnh & Quay phim",
    } satisfies Prisma.CategoryCreateInput });
    const campingCategory = await db.category.create({ data: {
      name: "Cắm trại & Ngoài trời",
    } satisfies Prisma.CategoryCreateInput });
    const toolsCategory = await db.category.create({ data: {
      name: "Dụng cụ & Sửa chữa",
    } satisfies Prisma.CategoryCreateInput });

    // Tin A: 2 ảnh, 3 bậc giá, cọc 35%, lịch 61 ngày FREE trừ "hôm nay + 5" là BOOKED.
    const itemA = await db.item.create({ data: {
      ownerId: ownerActive.id,
      categoryId: cameraCategory.id,
      title: "Máy ảnh Sony A7 III + lens 28-70mm",
      // Mô tả mang nguyên từ khóa có khoảng trắng hai đầu (xem paddedCameraKeyword).
      description: `Cho thuê ${paddedCameraKeyword} full-frame kèm lens kit, 2 pin và túi đựng.`,
      replacementValueVnd: 40_000_000,
      status: "ACTIVE",
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
    } satisfies Prisma.ItemUncheckedCreateInput });
    // Tin B: 1 ảnh, 2 bậc giá, cọc 30%, 60 ngày FREE liên tục từ hôm nay.
    const itemB = await db.item.create({ data: {
      ownerId: ownerActive.id,
      categoryId: campingCategory.id,
      title: "Lều cắm trại 4 người",
      description: "Lều 2 lớp chống nước, kèm cọc và bạt lót.",
      replacementValueVnd: 3_000_000,
      status: "ACTIVE",
      createdAt: new Date("2026-11-02T00:00:00.000Z"),
    } satisfies Prisma.ItemUncheckedCreateInput });
    const itemC = await db.item.create({ data: {
      ownerId: ownerActive.id,
      categoryId: cameraCategory.id,
      title: "Thiết bị đang bị đình chỉ",
      replacementValueVnd: 1_000_000,
      status: "SUSPENDED",
      createdAt: new Date("2026-11-03T00:00:00.000Z"),
    } satisfies Prisma.ItemUncheckedCreateInput });
    const itemD = await db.item.create({ data: {
      ownerId: ownerActive.id,
      categoryId: campingCategory.id,
      title: "Thiết bị đã lưu trữ",
      replacementValueVnd: 1_000_000,
      status: "ARCHIVED",
      createdAt: new Date("2026-11-04T00:00:00.000Z"),
    } satisfies Prisma.ItemUncheckedCreateInput });
    // Tin E: ACTIVE nhưng chủ bị khóa — repository để nguyên, service chặn.
    const itemE = await db.item.create({ data: {
      ownerId: ownerLocked.id,
      categoryId: cameraCategory.id,
      title: "Thiết bị của chủ bị khóa",
      replacementValueVnd: 1_000_000,
      status: "ACTIVE",
      createdAt: new Date("2026-11-05T00:00:00.000Z"),
    } satisfies Prisma.ItemUncheckedCreateInput });

    await db.itemPhoto.createMany({ data: [
      { itemId: itemA.id, url: "https://cdn.gearloop.test/items/a-1.jpg" },
      { itemId: itemA.id, url: "https://cdn.gearloop.test/items/a-2.jpg" },
    ] satisfies Prisma.ItemPhotoCreateManyInput[] });
    await db.itemPhoto.createMany({ data: [
      { itemId: itemB.id, url: "https://cdn.gearloop.test/items/b-1.jpg" },
    ] satisfies Prisma.ItemPhotoCreateManyInput[] });

    await db.rateTier.createMany({ data: [
      { itemId: itemA.id, minDays: 1, maxDays: 2, pricePerDayVnd: 250_000 },
      { itemId: itemA.id, minDays: 3, maxDays: 6, pricePerDayVnd: 200_000 },
      { itemId: itemA.id, minDays: 7, maxDays: null, pricePerDayVnd: 150_000 },
    ] satisfies Prisma.RateTierCreateManyInput[] });
    await db.rateTier.createMany({ data: [
      { itemId: itemB.id, minDays: 1, maxDays: 2, pricePerDayVnd: 120_000 },
      { itemId: itemB.id, minDays: 3, maxDays: null, pricePerDayVnd: 90_000 },
    ] satisfies Prisma.RateTierCreateManyInput[] });
    // Tin C/D/E chỉ cần một bậc giá minh họa; chúng không được vào kết quả công khai.
    await db.rateTier.createMany({ data: [
      { itemId: itemC.id, minDays: 1, maxDays: null, pricePerDayVnd: 99_000 },
      { itemId: itemD.id, minDays: 1, maxDays: null, pricePerDayVnd: 99_000 },
      { itemId: itemE.id, minDays: 1, maxDays: null, pricePerDayVnd: 99_000 },
    ] satisfies Prisma.RateTierCreateManyInput[] });

    await db.depositPolicy.create({ data: {
      itemId: itemA.id, percent: 35,
    } satisfies Prisma.DepositPolicyUncheckedCreateInput });
    await db.depositPolicy.create({ data: {
      itemId: itemB.id, percent: 30,
    } satisfies Prisma.DepositPolicyUncheckedCreateInput });

    // BOOKED chỉ hợp lệ khi ngày nằm trong [startDate, endDate] của booking cùng tin.
    const bookedDay = shiftIsoDay(today, 5);
    const booking = await db.booking.create({ data: {
      itemId: itemA.id,
      renterId: renter.id,
      startDate: utcDay(shiftIsoDay(today, 4)),
      endDate: utcDay(bookedDay),
      status: "REQUESTED",
      totalVnd: 1_000_000,
      depositVnd: 350_000,
    } satisfies Prisma.BookingUncheckedCreateInput });

    const calendarA: Prisma.CalendarDayCreateManyInput[] = [];
    for (let offset = 0; offset <= 60; offset += 1) {
      const date = utcDay(shiftIsoDay(today, offset));
      calendarA.push(offset === 5
        ? { itemId: itemA.id, date, kind: "BOOKED", bookingId: booking.id }
        : { itemId: itemA.id, date, kind: "FREE" });
    }
    const calendarB: Prisma.CalendarDayCreateManyInput[] = [];
    for (let offset = 0; offset < 60; offset += 1) {
      calendarB.push({ itemId: itemB.id, date: utcDay(shiftIsoDay(today, offset)), kind: "FREE" });
    }
    await db.calendarDay.createMany({ data: [...calendarA, ...calendarB] });

    return {
      today,
      bookedDay,
      ownerActive: { id: ownerActive.id, fullName: ownerActive.fullName },
      ownerSecond: { id: ownerSecond.id, fullName: ownerSecond.fullName },
      ownerLocked: { id: ownerLocked.id, fullName: ownerLocked.fullName },
      renter: { id: renter.id },
      cameraCategory: { id: cameraCategory.id, name: cameraCategory.name },
      campingCategory: { id: campingCategory.id, name: campingCategory.name },
      toolsCategory: { id: toolsCategory.id, name: toolsCategory.name },
      items: { a: itemA.id, b: itemB.id, c: itemC.id, d: itemD.id, e: itemE.id },
    };
  };

  describe("AC-004-01 — danh sách tin công khai", () => {
    it("chỉ tính tin ACTIVE của chủ đang hoạt động: bỏ SUSPENDED, ARCHIVED và chủ bị khóa", async () => {
      const page = await repository.findPublicItems({ sort: "newest", page: 1, pageSize: 12 });

      expect(page.total).toBe(2);
      // Mới nhất trước: B tạo sau A.
      expect(page.items.map((row) => row.id)).toEqual([fixture.items.b, fixture.items.a]);
      expect(page.items.map((row) => row.id)).not.toContain(fixture.items.c);
      expect(page.items.map((row) => row.id)).not.toContain(fixture.items.d);
      expect(page.items.map((row) => row.id)).not.toContain(fixture.items.e);
    });

    it("mỗi dòng kèm ảnh, bậc giá, tên danh mục và tên chủ; JSON không lộ email hay mật khẩu", async () => {
      const { items } = await repository.findPublicItems({ sort: "newest", page: 1, pageSize: 12 });

      for (const row of items) {
        expect(Array.isArray(row.photos)).toBe(true);
        expect(row.photos.length).toBeGreaterThan(0);
        expect(Array.isArray(row.rateTiers)).toBe(true);
        expect(row.rateTiers.length).toBeGreaterThan(0);
        expect(row.category.name.length).toBeGreaterThan(0);
        expect(row.owner.fullName.length).toBeGreaterThan(0);
        expect(Object.keys(row.owner)).toEqual(["fullName"]);
        expect(row).not.toHaveProperty("email");
        expect(row).not.toHaveProperty("passwordHash");
      }

      const rowById = new Map(items.map((row) => [row.id, row]));
      const itemA = rowById.get(fixture.items.a);
      expect(itemA?.photos).toHaveLength(2);
      expect(itemA?.rateTiers).toHaveLength(3);
      expect(itemA?.category.name).toBe("Máy ảnh & Quay phim");
      expect(itemA?.owner.fullName).toBe(fixture.ownerActive.fullName);
      const itemB = rowById.get(fixture.items.b);
      expect(itemB?.category.name).toBe("Cắm trại & Ngoài trời");
      expect(itemB?.owner.fullName).toBe(fixture.ownerActive.fullName);

      const serialized = JSON.stringify(items);
      expect(serialized).not.toContain("email");
      expect(serialized).not.toContain("passwordHash");
    });
  });

  describe("AC-004-02 — tìm theo từ khóa", () => {
    it('từ khóa "LỀU" viết hoa chỉ khớp mô tả/tiêu đề của tin B', async () => {
      const page = await repository.findPublicItems({
        q: "LỀU", sort: "newest", page: 1, pageSize: 12,
      });

      expect(page.items.map((row) => row.id)).toEqual([fixture.items.b]);
      expect(page.total).toBe(1);
    });

    it('từ khóa "  máy ảnh " khớp tin A', async () => {
      const page = await repository.findPublicItems({
        q: paddedCameraKeyword, sort: "newest", page: 1, pageSize: 12,
      });

      expect(page.items.map((row) => row.id)).toEqual([fixture.items.a]);
      expect(page.total).toBe(1);
    });

    it('từ khóa không tồn tại trả danh sách rỗng và total 0', async () => {
      const page = await repository.findPublicItems({
        q: "không tồn tại xyz", sort: "newest", page: 1, pageSize: 12,
      });

      expect(page).toEqual({ items: [], total: 0 });
    });
  });

  describe("AC-004-02 — lọc theo khoảng ngày [from, to]", () => {
    it("khoảng đơn ngày trùng ngày BOOKED loại tin A: from = to = hôm nay + 5", async () => {
      const bookedDay = shiftIsoDay(fixture.today, 5);
      const page = await repository.findPublicItems({
        from: bookedDay, to: bookedDay, sort: "newest", page: 1, pageSize: 12,
      });

      expect(page.items.map((row) => row.id)).toEqual([fixture.items.b]);
      expect(page.total).toBe(1);
    });

    it("khoảng sau ngày BOOKED đưa tin A trở lại, giá ngày lấy từ bậc giá thấp nhất", async () => {
      const page = await repository.findPublicItems({
        from: shiftIsoDay(fixture.today, 6),
        to: shiftIsoDay(fixture.today, 7),
        sort: "newest",
        page: 1,
        pageSize: 12,
      });

      expect(page.items.map((row) => row.id)).toEqual([fixture.items.b, fixture.items.a]);
      expect(page.total).toBe(2);
      const itemA = page.items.find((row) => row.id === fixture.items.a);
      // Service quy đổi min(rateTiers) thành dailyPriceVnd — xem toCard trong public-item-service.
      const dailyPriceVnd = itemA?.rateTiers.reduce(
        (min, tier) => Math.min(min, tier.pricePerDayVnd),
        Number.POSITIVE_INFINITY,
      );
      expect(dailyPriceVnd).toBe(150_000);
    });

    it("khoảng trùm ngày BOOKED ở cuối loại tin A: from = hôm nay + 4, to = hôm nay + 5", async () => {
      const page = await repository.findPublicItems({
        from: shiftIsoDay(fixture.today, 4),
        to: shiftIsoDay(fixture.today, 5),
        sort: "newest",
        page: 1,
        pageSize: 12,
      });

      expect(page.items.map((row) => row.id)).toEqual([fixture.items.b]);
      expect(page.total).toBe(1);
    });

    it("khoảng dừng trước ngày BOOKED vẫn giữ tin A: from = hôm nay, to = hôm nay + 4", async () => {
      const page = await repository.findPublicItems({
        from: fixture.today,
        to: shiftIsoDay(fixture.today, 4),
        sort: "newest",
        page: 1,
        pageSize: 12,
      });

      expect(page.items.map((row) => row.id)).toContain(fixture.items.a);
      expect(page.total).toBe(2);
    });

    // #292: chỉ cần một ngày trong khoảng không phải FREE (BLOCKED, BOOKED hay thiếu dòng) là loại tin.
    it("#292: ngày BLOCKED (bảo trì) trong khoảng loại tin B, ngoài khoảng thì không", async () => {
      const blockedDay = shiftIsoDay(fixture.today, 2);
      await db.calendarDay.update({
        where: { itemId_date: { itemId: fixture.items.b, date: utcDay(blockedDay) } },
        data: { kind: "BLOCKED" },
      });

      const covering = await repository.findPublicItems({
        from: shiftIsoDay(fixture.today, 1), to: shiftIsoDay(fixture.today, 3),
        sort: "newest", page: 1, pageSize: 12,
      });
      expect(covering.items.map((row) => row.id)).toEqual([fixture.items.a]);
      expect(covering.total).toBe(1);

      const after = await repository.findPublicItems({
        from: shiftIsoDay(fixture.today, 3), to: shiftIsoDay(fixture.today, 4),
        sort: "newest", page: 1, pageSize: 12,
      });
      expect(after.items.map((row) => row.id)).toEqual([fixture.items.b, fixture.items.a]);
    });

    it("#292: ngày thiếu dòng CalendarDay (chưa mở cho thuê) loại tin, kể cả khoảng vượt cuối lịch", async () => {
      await db.calendarDay.delete({
        where: { itemId_date: { itemId: fixture.items.a, date: utcDay(shiftIsoDay(fixture.today, 10)) } },
      });
      const gap = await repository.findPublicItems({
        from: shiftIsoDay(fixture.today, 9), to: shiftIsoDay(fixture.today, 11),
        sort: "newest", page: 1, pageSize: 12,
      });
      expect(gap.items.map((row) => row.id)).toEqual([fixture.items.b]);

      // Lịch B chỉ tới hôm nay + 59, lịch A tới hôm nay + 60.
      const beyond = await repository.findPublicItems({
        from: shiftIsoDay(fixture.today, 59), to: shiftIsoDay(fixture.today, 60),
        sort: "newest", page: 1, pageSize: 12,
      });
      expect(beyond.items.map((row) => row.id)).toEqual([fixture.items.a]);
      expect(beyond.total).toBe(1);
    });

    it("#292: tin của chủ bị khóa không vào kết quả dù đủ mọi ngày FREE", async () => {
      await db.calendarDay.create({
        data: { itemId: fixture.items.e, date: utcDay(shiftIsoDay(fixture.today, 1)), kind: "FREE" },
      });
      const page = await repository.findPublicItems({
        from: shiftIsoDay(fixture.today, 1), to: shiftIsoDay(fixture.today, 1),
        sort: "newest", page: 1, pageSize: 12,
      });
      expect(page.items.map((row) => row.id)).not.toContain(fixture.items.e);
      expect(page.total).toBe(2);
    });
  });

  describe("#292 — thứ tự cố định và phân trang trong cơ sở dữ liệu", () => {
    // 7 tin cùng createdAt, cùng giá: chỉ id phân xử thứ tự.
    const createTiedItems = async () => {
      const ids: number[] = [];
      for (let index = 0; index < 7; index += 1) {
        const item = await db.item.create({ data: {
          ownerId: fixture.ownerSecond.id,
          categoryId: fixture.toolsCategory.id,
          title: `Khoan cùng giá ${index}`,
          replacementValueVnd: 2_000_000,
          status: "ACTIVE",
          createdAt: new Date("2026-11-10T00:00:00.000Z"),
          rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 50_000 }] },
        } satisfies Prisma.ItemUncheckedCreateInput });
        ids.push(item.id);
      }
      return ids;
    };

    it.each(["newest", "price_asc", "price_desc"] as const)(
      "sort=%s: các trang pageSize 3 ghép lại không lặp, không sót và theo id giảm dần khi hòa",
      async (sort) => {
        const tiedIds = await createTiedItems();
        const filters = { categoryId: fixture.toolsCategory.id, sort, pageSize: 3 };
        const pages = await Promise.all(
          [1, 2, 3].map((page) => repository.findPublicItems({ ...filters, page })),
        );

        expect(pages.map((page) => page.items.length)).toEqual([3, 3, 1]);
        expect(pages.every((page) => page.total === 7)).toBe(true);
        const seen = pages.flatMap((page) => page.items.map((row) => row.id));
        expect(seen).toEqual([...tiedIds].sort((a, b) => b - a));
      },
    );

    it("từ khóa chứa % hoặc _ chỉ khớp đúng ký tự đó, không thành ký tự đại diện", async () => {
      await db.item.create({ data: {
        ownerId: fixture.ownerSecond.id,
        categoryId: fixture.toolsCategory.id,
        title: "Pin sạc 100% dung lượng",
        replacementValueVnd: 500_000,
        status: "ACTIVE",
      } satisfies Prisma.ItemUncheckedCreateInput });

      const percent = await repository.findPublicItems({ q: "100%", sort: "newest", page: 1, pageSize: 12 });
      expect(percent.items.map((row) => row.title)).toEqual(["Pin sạc 100% dung lượng"]);
      const wildcard = await repository.findPublicItems({ q: "L_u", sort: "newest", page: 1, pageSize: 12 });
      expect(wildcard.total).toBe(0);
    });
  });

  describe("AC-004-03 — lọc danh mục và sắp xếp", () => {
    it("lọc theo categoryId chỉ trả tin thuộc danh mục đó", async () => {
      const page = await repository.findPublicItems({
        categoryId: fixture.cameraCategory.id, sort: "newest", page: 1, pageSize: 12,
      });

      expect(page.items.map((row) => row.id)).toEqual([fixture.items.a]);
      expect(page.total).toBe(1);
    });

    it("sắp xếp price_asc đặt giá ngày thấp nhất lên trước: B (90.000) rồi A (150.000)", async () => {
      const page = await repository.findPublicItems({ sort: "price_asc", page: 1, pageSize: 12 });

      expect(page.items.map((row) => row.id)).toEqual([fixture.items.b, fixture.items.a]);
      // Service quy đổi min(rateTiers) thành dailyPriceVnd — xem toCard trong public-item-service.
      expect(page.items.map((row) => row.rateTiers.reduce(
        (min, tier) => Math.min(min, tier.pricePerDayVnd),
        Number.POSITIVE_INFINITY,
      ))).toEqual([90_000, 150_000]);
    });

    it("sắp xếp price_desc đảo ngược lại: A (150.000) rồi B (90.000)", async () => {
      const page = await repository.findPublicItems({ sort: "price_desc", page: 1, pageSize: 12 });

      expect(page.items.map((row) => row.id)).toEqual([fixture.items.a, fixture.items.b]);
    });

    it("tin không có bậc giá nào luôn xếp cuối ở cả hai chiều sắp xếp", async () => {
      const itemF = await db.item.create({ data: {
        ownerId: fixture.ownerActive.id,
        categoryId: fixture.toolsCategory.id,
        title: "Dụng cụ chưa có bậc giá",
        replacementValueVnd: 500_000,
        status: "ACTIVE",
        createdAt: new Date("2026-11-06T00:00:00.000Z"),
      } satisfies Prisma.ItemUncheckedCreateInput });
      try {
        const ascending = await repository.findPublicItems({ sort: "price_asc", page: 1, pageSize: 12 });
        expect(ascending.items.map((row) => row.id))
          .toEqual([fixture.items.b, fixture.items.a, itemF.id]);
        expect(ascending.total).toBe(3);

        const descending = await repository.findPublicItems({ sort: "price_desc", page: 1, pageSize: 12 });
        expect(descending.items.map((row) => row.id))
          .toEqual([fixture.items.a, fixture.items.b, itemF.id]);
        expect(descending.total).toBe(3);
      } finally {
        await db.item.deleteMany({ where: { id: itemF.id } });
      }
    });
  });

  describe("Phân trang", () => {
    it("trang 1 với pageSize 1 trả một tin và total đúng tổng", async () => {
      const page = await repository.findPublicItems({ sort: "newest", page: 1, pageSize: 1 });

      expect(page.items).toHaveLength(1);
      expect(page.items[0]?.id).toBe(fixture.items.b);
      expect(page.total).toBe(2);
    });

    it("trang 2 trả tin thứ hai và total không đổi", async () => {
      const page = await repository.findPublicItems({ sort: "newest", page: 2, pageSize: 1 });

      expect(page.items).toHaveLength(1);
      expect(page.items[0]?.id).toBe(fixture.items.a);
      expect(page.total).toBe(2);
    });

    it("trang vượt quá tổng trả danh sách rỗng nhưng vẫn giữ total, không ném lỗi", async () => {
      const page = await repository.findPublicItems({ sort: "newest", page: 999, pageSize: 1 });

      expect(page).toEqual({ items: [], total: 2 });
    });

    it("sắp xếp newest ổn định qua nhiều lần gọi", async () => {
      const filters = { sort: "newest", page: 1, pageSize: 12 } as const;
      const first = await repository.findPublicItems(filters);
      const second = await repository.findPublicItems(filters);

      expect(first.items.map((row) => row.id)).toEqual(second.items.map((row) => row.id));
      expect(first.total).toBe(second.total);
      expect(second.items.map((row) => row.id)).toEqual([fixture.items.b, fixture.items.a]);
    });
  });

  describe("AC-004-04 — chi tiết tin công khai", () => {
    it("trả đầy đủ danh mục, tên chủ, ảnh theo id tăng, bậc giá theo minDays tăng, cọc 35%", async () => {
      const detail = await repository.findPublicItemById(fixture.items.a);
      expect(detail).not.toBeNull();

      expect(detail?.category).toEqual({ id: fixture.cameraCategory.id, name: "Máy ảnh & Quay phim" });
      expect(detail?.owner.fullName).toBe(fixture.ownerActive.fullName);
      expect(detail?.depositPolicy?.percent).toBe(35);

      const photoIds = detail?.photos.map((photo) => photo.id) ?? [];
      expect(photoIds).toHaveLength(2);
      expect(photoIds).toEqual([...photoIds].sort((left, right) => left - right));
      expect(new Set(detail?.photos.map((photo) => photo.url)).size).toBe(2);

      expect(detail?.rateTiers.map((tier) => tier.minDays)).toEqual([1, 3, 7]);
      expect(detail?.rateTiers.map((tier) => tier.pricePerDayVnd)).toEqual([250_000, 200_000, 150_000]);
    });

    it("chỉ trả ngày FREE từ hôm nay trở đi, sắp theo ngày tăng, không chứa ngày BOOKED", async () => {
      const detail = await repository.findPublicItemById(fixture.items.a);

      const dayKeys = (detail?.calendarDays ?? []).map((day) => isoDay(day.date));
      const expectedFreeDays: string[] = [];
      for (let offset = 0; offset <= 60; offset += 1) {
        if (offset !== 5) expectedFreeDays.push(shiftIsoDay(fixture.today, offset));
      }
      expect(dayKeys).toEqual(expectedFreeDays);
      expect(dayKeys).not.toContain(fixture.bookedDay);
      expect(dayKeys[0]).toBe(fixture.today);
    });
  });

  describe("AC-004-04 — dữ liệu lỗi hoặc thiếu", () => {
    it("tin SUSPENDED không trả về", async () => {
      expect(await repository.findPublicItemById(fixture.items.c)).toBeNull();
    });

    it("tin ARCHIVED không trả về", async () => {
      expect(await repository.findPublicItemById(fixture.items.d)).toBeNull();
    });

    it("id không tồn tại trả null thay vì ném lỗi", async () => {
      expect(await repository.findPublicItemById(999_999)).toBeNull();
    });

    it("tin của chủ bị khóa: repository giữ nguyên, service chặn bằng ERR-USR-004", async () => {
      // Cố ý không kiểm thử ở đây: khóa owner.isActive thuộc trách nhiệm của
      // public-item-service.getPublicItemDetail (nó đối chiếu row.owner.isActive),
      // còn findPublicItemById chỉ lọc status ACTIVE nên vẫn trả dòng của tin E.
      expect(await repository.findPublicItemById(fixture.items.e)).not.toBeNull();
    });
  });

  describe("Danh mục còn tin công khai", () => {
    it("chỉ giữ danh mục có tin ACTIVE của chủ đang hoạt động, sắp theo tên tăng dần", async () => {
      const categories = await repository.findPublicCategories();

      expect(categories.map((category) => category.id))
        .toEqual([fixture.campingCategory.id, fixture.cameraCategory.id]);
      expect(categories.map((category) => category.name))
        .toEqual(["Cắm trại & Ngoài trời", "Máy ảnh & Quay phim"]);
      expect(categories.map((category) => category.id)).not.toContain(fixture.toolsCategory.id);
    });
  });
});