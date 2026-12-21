import { expect, test, type Page } from "@playwright/test";
import { signOutViaAccountMenu } from "./helpers/navbar";
import { PrismaClient } from "@prisma/client";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

function bookingCard(page: Page, bookingId: number) {
  return page
    .locator("p")
    .filter({ hasText: new RegExp(`^Đơn #${bookingId} ·`) })
    .locator(
      'xpath=ancestor::div[.//*[contains(text(), "Khung ngày:")]][1]',
    );
}

test("shows enabled owner and renter actions only for actionable booking states", async ({
  page,
}) => {
  const prisma = new PrismaClient();
  const bookingIds: number[] = [];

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
      where: { ownerId: owner.id, status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: { id: true },
    });

    const fixtures = [
      { status: "REQUESTED", startDate: "2030-08-01", endDate: "2030-08-03" },
      { status: "APPROVED", startDate: "2030-09-01", endDate: "2030-09-03" },
      { status: "CANCELLED", startDate: "2030-10-01", endDate: "2030-10-03" },
    ] as const;
    for (const fixture of fixtures) {
      const booking = await prisma.booking.create({
        data: {
          itemId: item.id,
          renterId: renter.id,
          startDate: new Date(`${fixture.startDate}T00:00:00.000Z`),
          endDate: new Date(`${fixture.endDate}T00:00:00.000Z`),
          status: fixture.status,
          totalVnd: 750_000,
          depositVnd: 19_250_000,
        },
        select: { id: true },
      });
      bookingIds.push(booking.id);
    }
    const [requestedId, approvedId, cancelledId] = bookingIds;

    await signIn(page, "mai@gearloop.local");
    await page.goto("/requests");
    const requestedForOwner = bookingCard(page, requestedId);
    await expect(
      requestedForOwner.getByRole("button", { name: "Duyệt đơn", exact: true }),
    ).toBeEnabled();
    await expect(
      requestedForOwner.getByRole("button", { name: "Từ chối", exact: true }),
    ).toBeEnabled();
    await expect(
      requestedForOwner.getByRole("button", { name: "Hủy đơn", exact: true }),
    ).toHaveCount(0);
    await expect(
      requestedForOwner.getByRole("link", {
        name: "Xem mã OTC & biên bản giao nhận",
        exact: true,
      }),
    ).toHaveCount(0);
    const approvedForOwner = bookingCard(page, approvedId);
    await expect(
      approvedForOwner.getByRole("link", {
        name: "Xem mã OTC & biên bản giao nhận",
        exact: true,
      }),
    ).toHaveAttribute("href", `/bookings/${approvedId}/handover`);
    await expect(
      approvedForOwner.getByRole("button", {
        name: "Hủy đơn đã duyệt",
        exact: true,
      }),
    ).toBeEnabled();
    await expect(
      approvedForOwner.getByRole("button", { name: "Duyệt đơn", exact: true }),
    ).toHaveCount(0);
    const cancelledForOwner = bookingCard(page, cancelledId);
    await expect(cancelledForOwner.getByText("Đã hủy", { exact: true })).toBeVisible();
    await expect(cancelledForOwner.getByRole("button")).toHaveCount(0);
    await expect(
      cancelledForOwner.getByRole("link", {
        name: "Xem mã OTC & biên bản giao nhận",
        exact: true,
      }),
    ).toHaveCount(0);

    await signOutViaAccountMenu(page);
    await expect(page).toHaveURL("/");
    await signIn(page, "an@gearloop.local");
    await page.goto("/bookings");
    for (const bookingId of [requestedId, approvedId]) {
      await expect(
        bookingCard(page, bookingId).getByRole("button", {
          name: "Hủy đơn",
          exact: true,
        }),
      ).toBeEnabled();
    }
    const cancelledForRenter = bookingCard(page, cancelledId);
    await expect(cancelledForRenter.getByText("Đã hủy", { exact: true })).toBeVisible();
    await expect(cancelledForRenter.getByRole("button")).toHaveCount(0);
  } finally {
    await prisma.booking.deleteMany({ where: { id: { in: bookingIds } } });
    await prisma.$disconnect();
  }
});
