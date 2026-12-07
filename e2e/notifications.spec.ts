import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

test("redirects unauthenticated visitors from /notifications to /login", async ({
  page,
}) => {
  await page.goto("/notifications");
  await expect(page).toHaveURL(/\/login/);

  const res = await page.request.get("/api/notifications");
  expect(res.status()).toBe(401);
});

test("shows unread badge, marks read, and reflects live CANCELLED booking state (AC-006-02/03)", async ({
  page,
}) => {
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
        userId: owner.id,
        code: "NTF-001",
        bookingId: booking.id,
        itemId: item.id,
      },
      select: { id: true },
    });
    notificationId = notification.id;

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("mai@gearloop.local");
    await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page).toHaveURL("/", { timeout: 15_000 });

    const bell = page.getByRole("button", { name: /Thông báo \(1 chưa đọc\)/ });
    await expect(bell).toBeVisible();
    await bell.click();

    await expect(
      page.getByRole("region", { name: "Danh sách thông báo gần đây" }),
    ).toContainText("Đã hủy");

    await page
      .getByRole("region", { name: "Danh sách thông báo gần đây" })
      .getByRole("button", { name: /Yêu cầu thuê \(Đã hủy\)/ })
      .click();

    await expect(page).toHaveURL(
      new RegExp(`/notifications\\?selected=${notification.id}`),
    );
    await expect(
      page.getByRole("heading", { name: "Trung tâm thông báo" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Yêu cầu thuê này không còn ở trạng thái chờ duyệt nên không mở thao tác duyệt/từ chối.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Chưa đọc (0)" }),
    ).toBeVisible();
  } finally {
    if (notificationId !== undefined) {
      await prisma.notification.deleteMany({ where: { id: notificationId } });
    }
    if (bookingId !== undefined) {
      await prisma.booking.deleteMany({ where: { id: bookingId } });
    }
    await prisma.$disconnect();
  }
});
