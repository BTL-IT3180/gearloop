import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";

const prisma = new PrismaClient();

async function signIn(page: Page, email: string, password: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
}

test.describe("Voucher wallet and booking selection journey", () => {
  test.describe.configure({ mode: "serial" });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test("renter views voucher wallet, applies voucher on booking, and sees voucher released after owner rejects", async ({
    page,
  }) => {
    const suffix = Date.now().toString(36).slice(-6).toUpperCase();
    const renterEmail = `e2e-voucher-${suffix.toLowerCase()}@gearloop.local`;
    const itemTitle = `E2E Voucher Gear ${suffix}`;
    const voucherCode = `GL-E2E-${suffix}`;

    const [seedRenter, owner, category, activePickupPoint] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: "an@gearloop.local" } }),
      prisma.user.findUniqueOrThrow({ where: { email: "mai@gearloop.local" } }),
      prisma.category.findFirstOrThrow({ orderBy: { id: "asc" } }),
      prisma.pickupPoint.findFirstOrThrow({
        where: { status: "ACTIVE" },
        orderBy: { id: "asc" },
        select: { id: true },
      }),
    ]);

    const renter = await prisma.user.create({
      data: {
        email: renterEmail,
        fullName: `Renter Voucher ${suffix}`,
        passwordHash: seedRenter.passwordHash,
        role: "RENTER",
        isActive: true,
      },
    });

    const item = await prisma.item.create({
      data: {
        ownerId: owner.id,
        categoryId: category.id,
        title: itemTitle,
        description: "Temporary item for voucher wallet E2E verification.",
        condition: "Tốt",
        replacementValueVnd: 10_000_000,
        status: "ACTIVE",
        photos: {
          create: [{ url: "/images/camera.jpg", isBaseline: true }],
        },
        rateTiers: {
          create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 500_000 }],
        },
        depositPolicy: {
          create: { percent: 20 },
        },
        pickupPoints: {
          create: [{ pickupPointId: activePickupPoint.id }],
        },
        calendarDays: {
          create: [
            { date: new Date("2030-12-20T00:00:00.000Z"), kind: "FREE" },
            { date: new Date("2030-12-21T00:00:00.000Z"), kind: "FREE" },
          ],
        },
      },
    });

    const sourceBooking = await prisma.booking.create({
      data: {
        itemId: item.id,
        renterId: renter.id,
        startDate: new Date("2030-11-10T00:00:00.000Z"),
        endDate: new Date("2030-11-11T00:00:00.000Z"),
        totalVnd: 1_000_000,
        depositVnd: 2_000_000,
        status: "CANCELLED",
      },
    });

    const voucher = await prisma.rentalVoucher.create({
      data: {
        code: voucherCode,
        recipientId: renter.id,
        sourceBookingId: sourceBooking.id,
        discountPercent: 10,
      },
    });

    try {
      await signIn(page, renterEmail, "demo123");

      await page.goto("/vouchers");
      await expect(page.getByText(voucherCode)).toBeVisible();
      await expect(page.getByText("Dùng được")).toBeVisible();

      await page.goto(`/items/${item.id}`);
      const voucherRadio = page.getByRole("radio", {
        name: new RegExp(`${voucherCode}.*giảm 10%`),
      });
      await expect(voucherRadio).toBeVisible();
      await voucherRadio.check();

      await expect(page.getByText("Tiền thuê sau giảm (ước tính)")).toBeVisible();
      await page.getByRole("button", { name: "Gửi yêu cầu đặt thuê" }).click();

      await expect(page.getByText(/Đã gửi yêu cầu đặt thuê #/)).toBeVisible();

      await page.getByRole("button", { name: "Đặt khung ngày khác" }).click();
      await expect(voucherRadio).toHaveCount(0);

      const createdBooking = await prisma.booking.findFirstOrThrow({
        where: {
          itemId: item.id,
          renterId: renter.id,
          appliedVoucherId: voucher.id,
        },
        orderBy: { id: "desc" },
      });

      expect(createdBooking.voucherDiscountVnd).toBe(100_000);
      expect(createdBooking.totalVnd).toBe(900_000);

      await page.goto("/vouchers");
      await expect(page.getByRole("heading", { level: 1, name: "Ví phiếu giảm giá" })).toBeVisible();
      await expect(page.getByText("Đang dùng cho đơn", { exact: true })).toBeVisible();
      await expect(page.getByText(`#${createdBooking.id} · ${itemTitle}`, { exact: true })).toBeVisible();
      await expect(page.getByText(new RegExp(`Đang dùng cho đơn.*#${createdBooking.id}`))).toHaveCount(0);

      await signIn(page, "mai@gearloop.local", "demo123");
      await page.goto("/requests");

      const bookingCard = page
        .locator("[id^='booking-']")
        .filter({ hasText: itemTitle })
        .first();
      await expect(bookingCard).toBeVisible();
      await bookingCard.getByRole("button", { name: "Từ chối" }).click();
      await expect(page.getByText(new RegExp(`Đã từ chối đơn #${createdBooking.id}`))).toBeVisible();

      await signIn(page, renterEmail, "demo123");
      await page.goto("/vouchers");
      await expect(page.getByText(voucherCode)).toBeVisible();
      await expect(page.getByText("Dùng được")).toBeVisible();
    } finally {
      await prisma.item.update({
        where: { id: item.id },
        data: { status: "ARCHIVED" },
      });
    }
  });
});
