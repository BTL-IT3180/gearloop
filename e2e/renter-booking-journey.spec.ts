import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { formatDayRange, formatVnd } from "../src/features/items/format";

const SONY = "Máy ảnh Sony A7 III + lens 28-70mm";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("an@gearloop.local");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.documentElement;
        return root !== null && root.scrollWidth <= window.innerWidth;
      }),
    )
    .toBe(true);
}

function utcDateAfter(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`keeps booking validation and submission state usable at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await signIn(page);
    await page
      .getByRole("searchbox", { name: "Tìm thiết bị" })
      .fill("Sony A7");
    await page
      .getByRole("button", { name: "Tìm thiết bị", exact: true })
      .click();
    await page.getByRole("link", { name: SONY, exact: true }).click();
    await expect(page).toHaveURL(/\/items\/\d+$/);

    const startDate = utcDateAfter(30);
    const endDate = utcDateAfter(31);
    const startInput = page.getByLabel("Ngày bắt đầu", { exact: true });
    const endInput = page.getByLabel("Ngày kết thúc", { exact: true });
    await page.waitForLoadState("networkidle");
    await startInput.fill(endDate);
    await expect(endInput).toHaveAttribute("min", endDate);
    await endInput.fill(startDate);
    await expect(endInput).toHaveValue(startDate);
    const submit = page.getByRole("button", {
      name: "Gửi yêu cầu đặt thuê",
      exact: true,
    });
    const bookingForm = page.locator("form").filter({ has: submit });
    const formError = bookingForm.getByRole("alert");
    await submit.click();
    await expect(formError).toHaveText(
      "Ngày kết thúc phải sau ngày bắt đầu.",
    );
    await expectNoHorizontalOverflow(page);

    await startInput.fill(startDate);
    await expect(endInput).toHaveAttribute("min", startDate);
    await endInput.fill(endDate);
    await expect(page.getByText("Ước tính tiền thuê (2 ngày)")).toBeVisible();
    let releaseRequest!: () => void;
    const requestGate = new Promise<void>((resolve) => { releaseRequest = resolve; });
    await page.route("**/api/bookings", async (route) => {
      await requestGate;
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error:
            "Khung ngày bạn chọn đã có người đặt. Vui lòng chọn khung ngày khác.",
        }),
      });
    });
    try {
      await submit.click();
      await expect(submit).toBeDisabled();
      await expect(submit).toHaveAttribute("aria-busy", "true");
    } finally {
      releaseRequest();
    }
    await expect(formError).toHaveText(
      "Khung ngày bạn chọn đã có người đặt. Vui lòng chọn khung ngày khác.",
    );
    await expect(submit).toBeEnabled();
    await expect(submit).not.toHaveAttribute("aria-busy", "true");
    await expect(startInput).toHaveValue(startDate);
    await expect(endInput).toHaveValue(endDate);
    await expectNoHorizontalOverflow(page);
  });
}

test("submits a real booking through the UI and persists booking, calendar, and deposit ledger after reload", async ({
  page,
}) => {
  const prisma = new PrismaClient();
  const marker = randomUUID().slice(0, 8);
  const itemTitle = `E2E Real Booking ${marker}`;
  const expectedDepositVnd = 3_000_000;
  let itemId: number | null = null;

  try {
    const [owner, renter, category] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { email: "mai@gearloop.local" },
        select: { id: true },
      }),
      prisma.user.findUniqueOrThrow({
        where: { email: "an@gearloop.local" },
        select: { id: true },
      }),
      prisma.category.findFirstOrThrow({
        orderBy: { id: "asc" },
        select: { id: true },
      }),
    ]);

    const day0 = utcDateAfter(35);
    const day1 = utcDateAfter(36);
    const day2 = utcDateAfter(37);
    const day3 = utcDateAfter(38);
    const day4 = utcDateAfter(39);

    const activePickupPoint = await prisma.pickupPoint.findFirstOrThrow({
      where: { status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: { id: true, name: true },
    });

    const item = await prisma.item.create({
      data: {
        ownerId: owner.id,
        categoryId: category.id,
        title: itemTitle,
        description: "Thiết bị thử nghiệm luồng đặt chỗ E2E thật qua Chromium.",
        condition: "Hoạt động ổn định, sẵn sàng bàn giao.",
        replacementValueVnd: 10_000_000,
        status: "ACTIVE",
        photos: {
          create: [{ url: "/images/camera.jpg", isBaseline: true }],
        },
        rateTiers: {
          create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 300_000 }],
        },
        depositPolicy: {
          create: { percent: 30 },
        },
        pickupPoints: {
          create: [{ pickupPointId: activePickupPoint.id }],
        },
        calendarDays: {
          create: [day0, day1, day2, day3, day4].map((date) => ({
            date: new Date(`${date}T00:00:00.000Z`),
            kind: "FREE" as const,
          })),
        },
      },
      select: { id: true },
    });
    itemId = item.id;

    await signIn(page);
    await page.goto(`/items/${itemId}`);
    await expect(
      page.getByRole("heading", { name: itemTitle, exact: true }),
    ).toBeVisible();

    const availabilityAside = page.locator("aside");
    await expect(
      availabilityAside.getByText(formatDayRange(day0, day4), { exact: true }),
    ).toBeVisible();

    const startInput = page.getByLabel("Ngày bắt đầu", { exact: true });
    const endInput = page.getByLabel("Ngày kết thúc", { exact: true });
    await page.waitForLoadState("networkidle");
    await startInput.fill(day1);
    await expect(endInput).toHaveAttribute("min", day1);
    await endInput.fill(day2);
    await expect(page.getByText("Ước tính tiền thuê (2 ngày)")).toBeVisible();

    const submit = page.getByRole("button", {
      name: "Gửi yêu cầu đặt thuê",
      exact: true,
    });
    const bookingResponsePromise = page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === "/api/bookings" &&
        res.request().method() === "POST",
    );
    await submit.click();

    const bookingResponse = await bookingResponsePromise;
    const bookingPayload = (await bookingResponse.json()) as {
      data?: {
        id: number;
        itemId: number;
        status: string;
        startDate: string;
        endDate: string;
        depositVnd: number;
      };
      error?: string;
    };
    expect(bookingResponse.status(), JSON.stringify(bookingPayload)).toBe(200);
    if (!bookingPayload.data) {
      throw new Error(
        `Unexpected /api/bookings payload: ${JSON.stringify(bookingPayload)}`,
      );
    }
    const createdBooking = bookingPayload.data;
    const bookingId = createdBooking.id;
    expect(createdBooking).toMatchObject({
      itemId,
      status: "DEPOSIT_HELD",
      startDate: day1,
      endDate: day2,
      depositVnd: expectedDepositVnd,
    });

    await expect(
      page.getByText(`Đã gửi yêu cầu đặt thuê #${bookingId}`, { exact: true }),
    ).toBeVisible({ timeout: 15_000 });

    // Tải lại trang thiết bị để xác nhận lịch trống trên PostgreSQL đã tách đúng khoảng ngày đã đặt.
    await page.reload();
    await expect(
      page.getByRole("heading", { name: itemTitle, exact: true }),
    ).toBeVisible();
    await expect(
      availabilityAside.getByText(formatDayRange(day0, day4), { exact: true }),
    ).toHaveCount(0);
    await expect(
      availabilityAside.getByText(formatDayRange(day0, day0), { exact: true }),
    ).toBeVisible();
    await expect(
      availabilityAside.getByText(formatDayRange(day3, day4), { exact: true }),
    ).toBeVisible();

    // Tải lại trang đơn thuê để xác nhận đơn đặt và số tiền cọc đã ghi sổ HOLD vẫn hiển thị bền vững.
    await page.goto("/bookings");
    await page.reload();
    const bookingCard = page.locator(`#booking-${bookingId}`);
    await expect(bookingCard).toBeVisible({ timeout: 15_000 });
    await expect(
      bookingCard.getByRole("link", { name: itemTitle, exact: true }),
    ).toBeVisible();
    await expect(
      bookingCard.getByText("Chờ duyệt (đã giữ cọc)", { exact: true }),
    ).toBeVisible();
    await expect(
      bookingCard.getByText(formatDayRange(day1, day2), { exact: true }),
    ).toBeVisible();
    await expect(bookingCard.getByText("Đã ghi sổ HOLD:")).toContainText(
      formatVnd(expectedDepositVnd),
    );

    // Xác minh read-only trên PostgreSQL thật: Booking, CalendarDay và DepositLedger.
    const persistedBooking = await prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        id: true,
        itemId: true,
        renterId: true,
        status: true,
        startDate: true,
        endDate: true,
        depositVnd: true,
      },
    });
    expect(persistedBooking).toEqual({
      id: bookingId,
      itemId,
      renterId: renter.id,
      status: "DEPOSIT_HELD",
      startDate: new Date(`${day1}T00:00:00.000Z`),
      endDate: new Date(`${day2}T00:00:00.000Z`),
      depositVnd: expectedDepositVnd,
    });

    const calendarDays = await prisma.calendarDay.findMany({
      where: { itemId },
      orderBy: { date: "asc" },
      select: { date: true, kind: true, bookingId: true },
    });
    expect(
      calendarDays.map((day) => ({
        date: day.date.toISOString().slice(0, 10),
        kind: day.kind,
        bookingId: day.bookingId,
      })),
    ).toEqual([
      { date: day0, kind: "FREE", bookingId: null },
      { date: day1, kind: "BOOKED", bookingId },
      { date: day2, kind: "BOOKED", bookingId },
      { date: day3, kind: "FREE", bookingId: null },
      { date: day4, kind: "FREE", bookingId: null },
    ]);

    const ledgerEntries = await prisma.depositLedger.findMany({
      where: { bookingId },
      orderBy: { id: "asc" },
      select: {
        bookingId: true,
        type: true,
        amountVnd: true,
        eventKey: true,
        createdById: true,
      },
    });
    expect(ledgerEntries).toEqual([
      {
        bookingId,
        type: "DEPOSIT_HELD",
        amountVnd: expectedDepositVnd,
        eventKey: `booking:${bookingId}:hold`,
        createdById: renter.id,
      },
    ]);
  } finally {
    if (itemId !== null) {
      const createdBookings = await prisma.booking.findMany({
        where: { itemId },
        select: { id: true },
      });
      const createdBookingIds = createdBookings.map((booking) => booking.id);

      await prisma.notification.deleteMany({
        where:
          createdBookingIds.length > 0
            ? { OR: [{ itemId }, { bookingId: { in: createdBookingIds } }] }
            : { itemId },
      });
      await prisma.calendarDay.deleteMany({ where: { itemId } });

      const ledgerCount =
        createdBookingIds.length > 0
          ? await prisma.depositLedger.count({
              where: { bookingId: { in: createdBookingIds } },
            })
          : 0;

      if (ledgerCount === 0) {
        if (createdBookingIds.length > 0) {
          await prisma.booking.deleteMany({
            where: { id: { in: createdBookingIds } },
          });
        }
        await prisma.depositPolicy.deleteMany({ where: { itemId } });
        await prisma.rateTier.deleteMany({ where: { itemId } });
        await prisma.itemPhoto.deleteMany({ where: { itemId } });
        await prisma.item.deleteMany({ where: { id: itemId } });
      } else {
        // DepositLedger là sổ append-only (trigger PostgreSQL chặn DELETE và FK RESTRICT tới Booking),
        // nên hủy các đơn cô lập và lưu trữ tin thử để không ảnh hưởng tới các test khác.
        await prisma.booking.updateMany({
          where: { id: { in: createdBookingIds } },
          data: { status: "CANCELLED" },
        });
        await prisma.item.update({
          where: { id: itemId },
          data: { status: "ARCHIVED" },
        });
      }
    }
    await prisma.$disconnect();
  }
});
