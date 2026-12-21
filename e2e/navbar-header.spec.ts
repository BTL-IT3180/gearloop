import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";

const prisma = new PrismaClient();

async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

test.describe("Navbar desktop navigation, avatar menu, and notification bell (#416)", () => {
  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test("desktop hides hamburger, shows horizontal nav, and puts sign-out inside avatar menu without right-edge overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, "an@gearloop.local");

    await expect(page.getByRole("button", { name: "Mở menu", exact: true })).not.toBeVisible();
    await expect(page.locator("nav.header-desktop-nav")).toBeVisible();
    await expect(page.locator(".account-identity")).not.toContainText("·");
    await expect(page.getByRole("menuitem", { name: "Đăng xuất", exact: true })).toHaveCount(0);

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      if (viewport.width < 1024) {
        await expect(page.getByRole("button", { name: "Mở menu", exact: true })).toBeVisible();
        await expect(page.locator("nav.header-desktop-nav")).not.toBeVisible();
      }
      await page.getByRole("button", { name: "Tài khoản", exact: true }).click();
      const menu = page.getByRole("menu", { name: "Tài khoản" });
      await expect(menu).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: "Hồ sơ của tôi", exact: true })).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: "Đăng xuất", exact: true })).toBeVisible();

      const box = await menu.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);

      await page.keyboard.press("Escape");
      await expect(menu).not.toBeVisible();
    }
  });

  test("notification bell badge matches unread count and disappears when marked all read", async ({
    page,
  }) => {
    const suffix = randomUUID().slice(0, 8);
    const seedRenter = await prisma.user.findUniqueOrThrow({
      where: { email: "an@gearloop.local" },
      select: { passwordHash: true },
    });

    const user = await prisma.user.create({
      data: {
        email: `e2e-bell-${suffix}@gearloop.local`,
        fullName: `Bell Tester ${suffix}`,
        passwordHash: seedRenter.passwordHash,
        role: "RENTER",
        isActive: true,
      },
    });

    await prisma.notification.createMany({
      data: [
        { userId: user.id, code: "NTF-002" },
        { userId: user.id, code: "NTF-002" },
      ],
    });

    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await signIn(page, user.email);

      const badge = page.locator(".notification-bell-badge");
      await expect(badge).toHaveText("2", { timeout: 10_000 });

      await page.goto("/notifications");
      await expect(page.getByRole("button", { name: "Chưa đọc (2)" })).toBeVisible();
      await page.getByRole("button", { name: "Đánh dấu tất cả đã đọc" }).click();

      await expect(page.getByRole("button", { name: "Chưa đọc (0)" })).toBeVisible();
      await expect(badge).toHaveCount(0);
    } finally {
      await prisma.notification.deleteMany({ where: { userId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
});
