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

test("admin can lock and unlock user accounts with audit + NTF-012 and locked login is blocked", async ({
  page,
}) => {
  const prisma = new PrismaClient();

  try {
    const huy = await prisma.user.findUniqueOrThrow({
      where: { email: "huy@gearloop.local" },
      select: { id: true },
    });

    // 1. Renter truy cập /admin bị từ chối (trang 403 + API trả 403 ERR-USR-008)
    await signIn(page, "an@gearloop.local");
    expect((await page.goto("/admin"))?.status()).toBe(403);
    await expect(
      page.getByRole("heading", { name: "Bạn không có quyền truy cập trang này." }),
    ).toBeVisible();
    const nonAdminApiRes = await page.request.get("/api/admin/users");
    expect(nonAdminApiRes.status()).toBe(403);
    expect((await nonAdminApiRes.json()).code).toBe("ERR-USR-008");

    // 2. Đăng xuất Renter, đăng nhập Admin và vào /admin -> chuyển tới /admin/users
    await signOutViaAccountMenu(page);
    await expect(page).toHaveURL("/");

    await signIn(page, "admin@gearloop.local");
    await page.goto("/admin");
    await expect(page).toHaveURL("/admin/users");
    await expect(
      page.getByRole("heading", { name: "Quản lý người dùng", level: 1 }),
    ).toBeVisible();

    const userCard = page.getByTestId(`user-card-${huy.id}`);
    await expect(userCard).toContainText("Đang hoạt động");

    // Kiểm tra validation lý do ngắn
    await userCard.getByRole("button", { name: "Khóa tài khoản" }).click();
    await userCard.getByRole("button", { name: "Xác nhận khóa tài khoản" }).click();
    await expect(userCard).toContainText("Vui lòng nhập lý do xử lý");

    // Khóa hợp lệ
    const lockReason = "Vi phạm quy định trả thiết bị nhiều lần";
    await userCard.getByLabel(/Lý do khóa tài khoản/).fill(lockReason);
    await userCard.getByRole("button", { name: "Xác nhận khóa tài khoản" }).click();

    await expect(page.getByRole("status")).toContainText("Hệ thống đã gửi thông báo cho người dùng.");
    await expect(page.getByRole("status")).not.toContainText(/NTF-/);
    await expect(userCard).toContainText("Đã khóa");
    await expect(userCard).toContainText(lockReason);

    // 3. Đăng xuất Admin, đăng nhập bằng tài khoản bị khóa -> ERR-USR-011
    await signOutViaAccountMenu(page);
    await expect(page).toHaveURL("/");

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("huy@gearloop.local");
    await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(
      page.getByRole("form", { name: "Đăng nhập" }).getByRole("alert"),
    ).toContainText(
      "Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ quản trị viên.",
    );

    // 4. Admin mở khóa lại cho tài khoản demo
    await signIn(page, "admin@gearloop.local");
    await page.goto("/admin/users");
    const lockedCard = page.getByTestId(`user-card-${huy.id}`);
    await lockedCard.getByRole("button", { name: "Mở khóa tài khoản" }).click();
    await lockedCard
      .getByLabel(/Lý do mở khóa tài khoản/)
      .fill("Người dùng đã khắc phục vi phạm và cam kết tuân thủ");
    await lockedCard.getByRole("button", { name: "Xác nhận mở khóa" }).click();

    await expect(lockedCard).toContainText("Đang hoạt động");

    // 5. Xác minh người dùng đăng nhập lại thành công
    await signOutViaAccountMenu(page);
    await expect(page).toHaveURL("/");
    await signIn(page, "huy@gearloop.local");
  } finally {
    await prisma.user.updateMany({
      where: { email: "huy@gearloop.local" },
      data: { isActive: true },
    });
    await prisma.$disconnect();
  }
});
