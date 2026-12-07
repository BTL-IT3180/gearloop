import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

test("redirects unauthenticated visitors from /notifications to /login", async ({
  page,
}) => {
  await page.goto("/notifications");
  await expect(page).toHaveURL(/\/login/);

  const res = await page.request.get("/api/notifications");
  expect(res.status()).toBe(401);
});

async function verifyBookingNotification(
  page: Page,
  email: string,
  code: "NTF-001" | "NTF-006",
  title: RegExp,
  listPath: "/requests" | "/bookings",
) {
  const prisma = new PrismaClient();
  let bookingId: number | undefined;
  let notificationId: number | undefined;

  try {
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: "mai@gearloop.local" },
      select: { id: true },
    });
    const renter = await prisma.user.findUniqueOrThrow({
      where: { email: "an@gearloop.local" },
      select: { id: true },
    });
    const item = await prisma.item.findFirstOrThrow({
      where: { ownerId: owner.id },
      select: { id: true, title: true },
    });

    const booking = await prisma.booking.create({
      data: {
        itemId: item.id,
        renterId: renter.id,
        startDate: new Date("2030-07-01T00:00:00.000Z"),
        endDate: new Date("2030-07-03T00:00:00.000Z"),
        status: "CANCELLED",
        totalVnd: 900_000,
        depositVnd: 3_000_000,
      },
      select: { id: true },
    });
    bookingId = booking.id;

    const notification = await prisma.notification.create({
      data: {
        userId: listPath === "/requests" ? owner.id : renter.id,
        code,
        bookingId: booking.id,
        itemId: item.id,
      },
      select: { id: true },
    });
    notificationId = notification.id;

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page).toHaveURL("/", { timeout: 15_000 });

    const bell = page.getByRole("button", {
      name: /Thông báo \([1-9]\d* chưa đọc\)/,
    });
    await expect(bell).toBeVisible();
    await bell.click();

    await expect(
      page.getByRole("region", { name: "Danh sách thông báo gần đây" }),
    ).toContainText("Đã hủy");

    await page
      .getByRole("region", { name: "Danh sách thông báo gần đây" })
      .getByRole("button", { name: title })
      .click();

    await expect(page).toHaveURL(`/notifications?selected=${notification.id}`);
    await expect(
      page.getByRole("heading", { name: "Trung tâm thông báo" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: title }).filter({ hasText: " · Đã đọc" }),
    ).toBeVisible();
    if (code === "NTF-001") {
      await expect(
        page.getByText(
          "Yêu cầu thuê này không còn ở trạng thái chờ duyệt nên không mở thao tác duyệt/từ chối.",
        ),
      ).toBeVisible();
    }

    await page
      .getByRole("link", { name: `Xem đơn thuê #${booking.id}`, exact: true })
      .click();
    await expect(page).toHaveURL(`${listPath}#booking-${booking.id}`);
    const target = page.locator(`#booking-${booking.id}`);
    await expect(target).toBeInViewport();
    await expect(target.getByRole("heading", { name: item.title })).toBeVisible();
    await expect(target.getByText("Đã hủy", { exact: true })).toBeVisible();
    await expect(
      target.getByRole("button", { name: /Duyệt đơn|Từ chối|Hủy đơn/ }),
    ).toHaveCount(0);
  } finally {
    if (notificationId !== undefined) {
      await prisma.notification.deleteMany({ where: { id: notificationId } });
    }
    if (bookingId !== undefined) {
      await prisma.booking.deleteMany({ where: { id: bookingId } });
    }
    await prisma.$disconnect();
  }
}

test("marks the owner's notification read and opens the exact request", async ({ page }) => {
  await verifyBookingNotification(
    page,
    "mai@gearloop.local",
    "NTF-001",
    /Yêu cầu thuê \(Đã hủy\)/,
    "/requests",
  );
});

test("marks the renter's notification read and opens the exact booking", async ({ page }) => {
  await verifyBookingNotification(
    page,
    "an@gearloop.local",
    "NTF-006",
    /Chủ thiết bị đã hủy lượt thuê/,
    "/bookings",
  );
});
