import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

test("admin can suspend/restore items, block public access, and inspect immutable audit logs", async ({
  page,
}) => {
  const prisma = new PrismaClient();
  let targetItemId: number | undefined;

  try {
    const item = await prisma.item.findFirstOrThrow({
      where: {
        status: "ACTIVE",
        owner: { isActive: true },
        bookings: {
          none: {
            status: {
              in: ["DEPOSIT_HELD", "APPROVED", "PICKED_UP", "RETURN_PENDING"],
            },
          },
        },
      },
      orderBy: { id: "asc" },
      select: { id: true, title: true },
    });
    targetItemId = item.id;

    // 1. Renter truy cập /admin/items và /admin/audit-logs bị chặn (404)
    await signIn(page, "an@gearloop.local");
    expect((await page.goto("/admin/items"))?.status()).toBe(404);
    expect((await page.goto("/admin/audit-logs"))?.status()).toBe(404);

    await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await expect(page).toHaveURL("/");

    // 2. Admin ẩn tin đăng trên /admin/items
    await signIn(page, "admin@gearloop.local");
    await page.goto("/admin/items");
    await expect(
      page.getByRole("heading", { name: "Quản lý tin đăng", level: 1 }),
    ).toBeVisible();

    const itemCard = page.getByTestId(`item-card-${targetItemId}`);
    await expect(itemCard).toContainText("Đang mở");

    await itemCard.getByRole("button", { name: "Ẩn tin đăng" }).click();
    const suspendReason = "Tin đăng vi phạm quy định thông tin thiết bị";
    await itemCard.getByLabel(/Lý do ẩn tin đăng/).fill(suspendReason);
    await itemCard.getByRole("button", { name: "Xác nhận ẩn tin đăng" }).click();

    await expect(page.getByRole("status")).toContainText("NTF-013");
    await expect(itemCard).toContainText("Bị tạm khóa");
    await expect(itemCard).toContainText(suspendReason);

    // 3. Trang công khai /items/:id trả 404 khi tin đang bị tạm ẩn
    const hiddenDetailRes = await page.goto(`/items/${targetItemId}`);
    expect(hiddenDetailRes?.status()).toBe(404);

    // 4. Admin bỏ ẩn tin đăng và xác minh hiển thị lại
    await page.goto("/admin/items");
    const suspendedCard = page.getByTestId(`item-card-${targetItemId}`);
    await suspendedCard.getByRole("button", { name: "Bỏ ẩn tin đăng" }).click();
    const restoreReason = "Chủ thiết bị đã cập nhật đúng mô tả sản phẩm";
    await suspendedCard.getByLabel(/Lý do bỏ ẩn tin đăng/).fill(restoreReason);
    await suspendedCard
      .getByRole("button", { name: "Xác nhận bỏ ẩn tin" })
      .click();

    await expect(suspendedCard).toContainText("Đang mở");
    const restoredDetailRes = await page.goto(`/items/${targetItemId}`);
    expect(restoredDetailRes?.status()).toBe(200);

    // 5. Nhật ký kiểm toán ghi nhận đủ thao tác
    await page.goto("/admin/audit-logs");
    await expect(
      page.getByRole("heading", { name: "Nhật ký kiểm toán", level: 1 }),
    ).toBeVisible();
    await expect(page.locator("main")).toContainText(suspendReason);
    await expect(page.locator("main")).toContainText(restoreReason);
  } finally {
    if (targetItemId !== undefined) {
      await prisma.item.updateMany({
        where: { id: targetItemId },
        data: { status: "ACTIVE" },
      });
    }
    await prisma.$disconnect();
  }
});
