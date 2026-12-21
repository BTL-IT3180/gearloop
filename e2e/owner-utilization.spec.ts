import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";

function utcDateOffset(offsetDays: number): string {
  const now = new Date();
  const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("button", { name: "Tài khoản", exact: true })).toBeVisible({ timeout: 15_000 });
}

test("US-017 (#319): OWNER views 50% and N/A utilization, validates ranges, and protects privacy", async ({
  browser,
}) => {
  const prisma = new PrismaClient();
  const suffix = randomUUID().slice(0, 8);
  const title50 = `E2E Util 50% ${suffix}`;
  const titleNa = `E2E Util NA ${suffix}`;
  let item50Id: number | null = null;
  let itemNaId: number | null = null;
  let bookingId: number | null = null;

  const guestCtx = await browser.newContext();
  const renterCtx = await browser.newContext();
  const ownerCtx = await browser.newContext();
  const guest = await guestCtx.newPage();
  const renter = await renterCtx.newPage();
  const owner = await ownerCtx.newPage();

  try {
    const [mai, lan, an, category] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: "mai@gearloop.local" } }),
      prisma.user.findUniqueOrThrow({ where: { email: "lan@gearloop.local" } }),
      prisma.user.findUniqueOrThrow({ where: { email: "an@gearloop.local" } }),
      prisma.category.findFirstOrThrow({ orderBy: { id: "asc" } }),
    ]);
    const lanItem = await prisma.item.findFirstOrThrow({
      where: { ownerId: lan.id },
      orderBy: { id: "asc" },
    });

    // Khoảng 7 ngày quá khứ: today-6 .. today
    const d0 = utcDateOffset(-6);
    const d1 = utcDateOffset(-5);
    const d2 = utcDateOffset(-4);
    const d3 = utcDateOffset(-3);
    const d4 = utcDateOffset(-2);
    const dEnd = utcDateOffset(0);

    const item50 = await prisma.item.create({
      data: {
        ownerId: mai.id,
        categoryId: category.id,
        title: title50,
        replacementValueVnd: 10_000_000,
      },
    });
    item50Id = item50.id;

    const booking = await prisma.booking.create({
      data: {
        itemId: item50.id,
        renterId: an.id,
        startDate: new Date(`${d0}T00:00:00.000Z`),
        endDate: new Date(`${d1}T00:00:00.000Z`),
        status: "APPROVED",
        totalVnd: 400_000,
        depositVnd: 3_000_000,
      },
    });
    bookingId = booking.id;

    // 2 BOOKED (d0, d1), 2 FREE (d2, d3), 1 BLOCKED (d4), 2 ngày thiếu dữ liệu -> 2/(2+2) = 50%
    await prisma.calendarDay.createMany({
      data: [
        { itemId: item50.id, date: new Date(`${d0}T00:00:00.000Z`), kind: "BOOKED", bookingId: booking.id },
        { itemId: item50.id, date: new Date(`${d1}T00:00:00.000Z`), kind: "BOOKED", bookingId: booking.id },
        { itemId: item50.id, date: new Date(`${d2}T00:00:00.000Z`), kind: "FREE" },
        { itemId: item50.id, date: new Date(`${d3}T00:00:00.000Z`), kind: "FREE" },
        { itemId: item50.id, date: new Date(`${d4}T00:00:00.000Z`), kind: "BLOCKED" },
      ],
    });

    const itemNa = await prisma.item.create({
      data: {
        ownerId: mai.id,
        categoryId: category.id,
        title: titleNa,
        replacementValueVnd: 2_000_000,
      },
    });
    itemNaId = itemNa.id;
    await prisma.calendarDay.create({
      data: { itemId: itemNa.id, date: new Date(`${d0}T00:00:00.000Z`), kind: "BLOCKED" },
    });

    // 1. Guest bị chuyển tới /login và API trả 401
    await guest.goto("/my-items/utilization");
    await expect(guest).toHaveURL(/\/login/);
    expect((await guest.request.get("/api/owner/analytics/utilization")).status()).toBe(401);

    // 2. RENTER bị chặn ERR-USR-008 ở cả UI và API (403)
    await signIn(renter, "an@gearloop.local");
    await renter.goto("/my-items/utilization");
    await expect(
      renter.getByRole("heading", { name: "Bạn không có quyền truy cập trang này." }),
    ).toBeVisible();
    expect((await renter.request.get("/api/owner/analytics/utilization")).status()).toBe(403);

    // 3. OWNER đi từ /my-items -> /my-items/utilization, lọc khoảng d0..dEnd
    await signIn(owner, "mai@gearloop.local");
    await owner.goto("/my-items");
    await owner.getByRole("link", { name: "Thống kê sử dụng" }).click();
    await expect(owner).toHaveURL(/\/my-items\/utilization/);

    await owner.getByLabel("Từ ngày").fill(d0);
    await owner.getByLabel("Đến ngày").fill(dEnd);
    await owner.getByRole("button", { name: "Áp dụng bộ lọc" }).click();

    const row50 = owner.getByRole("row").filter({ hasText: title50 });
    await expect(row50).toBeVisible({ timeout: 10_000 });
    await expect(row50).toContainText("50%");

    const rowNa = owner.getByRole("row").filter({ hasText: titleNa });
    await expect(rowNa).toBeVisible();
    await expect(rowNa).toContainText("N/A");
    await expect(rowNa).toContainText("Không có ngày để tính");

    // Không hiển thị đồ của chủ khác và không lộ dữ liệu người thuê
    const pageText = await owner.locator("main").innerText();
    expect(pageText).not.toContain(lanItem.title);
    expect(pageText).not.toContain("Nguyễn Văn An");
    expect(pageText).not.toContain("an@gearloop.local");

    // 4. Kiểm tra từ chối khoảng ngày ngược (ERR-USR-003) và vượt quá 90 ngày (ERR-USR-005)
    await owner.getByLabel("Từ ngày").fill(dEnd);
    await owner.getByLabel("Đến ngày").fill(d0);
    await owner.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
    await expect(owner.locator("main").getByRole("alert")).toBeVisible();

    await owner.getByLabel("Từ ngày").fill(utcDateOffset(-95));
    await owner.getByLabel("Đến ngày").fill(dEnd);
    await owner.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
    await expect(owner.locator("main").getByRole("alert")).toBeVisible();

    // 5. Từ chối itemId thuộc chủ khác (404 ERR-USR-004)
    const otherItemRes = await owner.request.get(
      `/api/owner/analytics/utilization?from=${d0}&to=${dEnd}&itemId=${lanItem.id}`,
    );
    expect(otherItemRes.status()).toBe(404);
    expect(await otherItemRes.json()).toMatchObject({ code: "ERR-USR-004" });
  } finally {
    await Promise.all([guestCtx.close(), renterCtx.close(), ownerCtx.close()]);
    if (item50Id) {
      await prisma.calendarDay.deleteMany({ where: { itemId: item50Id } });
    }
    if (itemNaId) {
      await prisma.calendarDay.deleteMany({ where: { itemId: itemNaId } });
    }
    if (bookingId) {
      await prisma.booking.deleteMany({ where: { id: bookingId } });
    }
    const createdIds = [item50Id, itemNaId].filter((id): id is number => id !== null);
    if (createdIds.length > 0) {
      await prisma.item.deleteMany({ where: { id: { in: createdIds } } });
    }
    await prisma.$disconnect();
  }
});
