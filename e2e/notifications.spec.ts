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
  title: string,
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

    if (listPath === "/bookings") {
      await page.setViewportSize({ width: 390, height: 700 });
    }
    const bell = page.getByRole("button", {
      name: /Thông báo \([1-9]\d* chưa đọc\)/,
    });
    await expect(bell).toBeVisible();
    await expect(bell).not.toHaveAttribute("aria-haspopup");
    await expect(bell).toHaveAttribute("aria-expanded", "false");
    await bell.click();

    const panel = page.getByRole("region", { name: "Danh sách thông báo gần đây" });
    const markAll = { name: "Đánh dấu tất cả đã đọc", exact: true };
    await expect(bell).toHaveAttribute("aria-expanded", "true");
    const entry = panel.getByRole("button", { name: title });
    await expect(entry.getByText(title, { exact: true })).toBeVisible();
    if (code === "NTF-006") {
      await expect(entry).toContainText("Tiền thuê đủ điều kiện hoàn (mô phỏng)");
      await expect(entry).toContainText("Bạn đã nhận Voucher 10% cho đơn thuê tiếp theo.");
    }
    await expect(panel).toBeInViewport({ ratio: 1 });
    await expect(panel.getByRole("button", markAll)).toBeVisible();
    await expect(panel).not.toContainText(/NTF-\d+|Mã sự kiện/);
    await panel.getByRole("link", { name: "Xem tất cả thông báo" }).click();
    await expect(page).toHaveURL("/notifications");
    await expect(page.getByRole("button", markAll)).toBeVisible();
    await expect(bell).toHaveAttribute("aria-expanded", "false");
    await bell.click();
    await entry.click();

    await expect(page).toHaveURL(`/notifications?selected=${notification.id}`);
    await expect(
      page.getByRole("heading", { name: "Trung tâm thông báo" }),
    ).toBeVisible();
    await expect(page.getByText(/NTF-\d+|Mã sự kiện/)).toHaveCount(0);
    if (listPath === "/bookings") {
      await expect(page.getByRole("button", { name: "Quay lại danh sách", exact: true })).toBeVisible();
    } else {
      await expect(
        page.getByRole("option", { name: /Yêu cầu thuê mới/, selected: true })
          .filter({ hasNotText: "Chưa đọc" }),
      ).toBeVisible();
    }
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
    "Yêu cầu thuê (Đã hủy)",
    "/requests",
  );
});

test("marks the renter's notification read and opens the exact booking", async ({ page }) => {
  await verifyBookingNotification(
    page,
    "an@gearloop.local",
    "NTF-006",
    "Chủ thiết bị đã hủy đơn thuê",
    "/bookings",
  );
});

test("opening one notification and reading all from the bell updates the open center", async ({ page }) => {
  const prisma = new PrismaClient();
  let userId: number | undefined;
  try {
    const renter = await prisma.user.findUniqueOrThrow({
      where: { email: "an@gearloop.local" },
      select: { passwordHash: true },
    });
    const user = await prisma.user.create({
      data: {
        email: `notifications-${crypto.randomUUID()}@gearloop.local`,
        fullName: "Người thuê thử nghiệm",
        passwordHash: renter.passwordHash,
        role: "RENTER",
        isActive: true,
        notifications: { create: [{ code: "NTF-002" }, { code: "NTF-003" }] },
      },
      select: { id: true, email: true, notifications: { select: { code: true, id: true } } },
    });
    userId = user.id;
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(user.email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page).toHaveURL("/", { timeout: 15_000 });
    const approved = user.notifications.find((entry) => entry.code === "NTF-002")!;
    const rejected = user.notifications.find((entry) => entry.code === "NTF-003")!;
    await page.goto(`/notifications?selected=${approved.id}`);
    await expect(
      page.getByRole("option", { name: /Đã được duyệt/, selected: true }),
    ).toContainText("Chưa đọc");
    await page.getByRole("button", { name: "Thông báo (2 chưa đọc)" }).click();
    const panel = page.getByRole("region", { name: "Danh sách thông báo gần đây" });
    await expect(
      panel.getByText("Chủ thiết bị đã duyệt đơn thuê", { exact: true }),
    ).toBeVisible();
    await panel.getByText("Chủ thiết bị đã từ chối đơn thuê", { exact: true }).click();
    await expect(page).toHaveURL(`/notifications?selected=${rejected.id}`);
    await expect(
      page.getByRole("option", { name: /Bị từ chối/, selected: true })
        .filter({ hasNotText: "Chưa đọc" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Chưa đọc (1)" }).click();
    await page.getByRole("button", { name: "Thông báo (1 chưa đọc)" }).click();
    await panel.getByRole("button", { name: "Đánh dấu tất cả đã đọc" }).click();
    await expect(page.getByRole("button", { name: "Thông báo", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Chưa đọc (0)" })).toBeVisible();
    await expect(page.getByText("Không còn thông báo chưa đọc")).toBeVisible();
    await expect(page.getByRole("button", { name: "Đánh dấu tất cả đã đọc" })).toHaveCount(0);
  } finally {
    if (userId !== undefined) {
      await prisma.notification.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } });
    }
    await prisma.$disconnect();
  }
});
