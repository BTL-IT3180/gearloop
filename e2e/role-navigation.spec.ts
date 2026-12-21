import { expect, test, type Page } from "@playwright/test";

const accounts = [
  {
    email: "an@gearloop.local",
    role: "RENTER",
    roleLabel: "Người thuê",
    liveRoutes: [
      { label: "Tin cho thuê", path: "/items", heading: "Tin cho thuê" },
      {
        label: "Đơn thuê của tôi",
        path: "/bookings",
        heading: "Đơn thuê của tôi",
      },
      {
        label: "Thông báo",
        path: "/notifications",
        heading: "Trung tâm thông báo",
      },
      {
        label: "Tiền cọc",
        path: "/deposits",
        heading: "Tiền cọc",
      },
    ],
    upcoming: ["Khiếu nại"],
  },
  {
    email: "mai@gearloop.local",
    role: "OWNER",
    roleLabel: "Chủ thiết bị",
    liveRoutes: [
      {
        label: "Tin cho thuê của tôi",
        path: "/my-items",
        heading: "Tin cho thuê của tôi",
      },
      { label: "Yêu cầu thuê", path: "/requests", heading: "Yêu cầu thuê" },
      { label: "Tiền cọc", path: "/deposits", heading: "Tiền cọc" },
      {
        label: "+ Đăng tin mới",
        path: "/items/new",
        heading: "Đăng tin cho thuê thiết bị",
      },
      {
        label: "Thông báo",
        path: "/notifications",
        heading: "Trung tâm thông báo",
      },
    ],
    upcoming: [],
  },
  {
    email: "admin@gearloop.local",
    role: "ADMIN",
    roleLabel: "Quản trị viên",
    liveRoutes: [
      { label: "Người dùng", path: "/admin/users", heading: "Quản lý người dùng" },
      { label: "Tin đăng", path: "/admin/items", heading: "Quản lý tin đăng" },
      { label: "Khiếu nại", path: "/disputes", heading: "Khiếu nại" },
      {
        label: "Nhật ký kiểm toán",
        path: "/admin/audit-logs",
        heading: "Nhật ký kiểm toán",
      },
      {
        label: "Thông báo",
        path: "/notifications",
        heading: "Trung tâm thông báo",
      },
    ],
    upcoming: ["Danh mục & Checklist"],
  },
] as const;

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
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

async function openDrawer(page: Page) {
  await page.getByRole("button", { name: "Mở menu", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog.getByRole("navigation", { name: "Điều hướng chính" });
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  for (const account of accounts) {
    test(`navigates real ${account.role} routes and marks unavailable destinations at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto("/login");
      await expect(
        page.getByRole("heading", { name: "Đăng nhập GearLoop", level: 1 }),
      ).toBeVisible();
      await expect(page.getByLabel("Email", { exact: true })).toBeInViewport({
        ratio: 1,
      });
      await expectNoHorizontalOverflow(page);
      await signIn(page, account.email);
      await expect(
        page.getByRole("heading", {
          name: "Thuê thiết bị, đừng mua hẳn.",
          level: 1,
        }),
      ).toBeVisible();
      await expect(page.locator(".account-identity")).toContainText(
        account.roleLabel,
      );
      await expectNoHorizontalOverflow(page);

      const isDesktop = viewport.width >= 1024;
      if (isDesktop) {
        await expect(
          page.getByRole("button", { name: "Mở menu", exact: true }),
        ).not.toBeVisible();
        await expect(page.locator("nav.header-desktop-nav")).toBeVisible();
      }

      for (const route of account.liveRoutes) {
        const navigation = isDesktop
          ? page.locator("nav.header-desktop-nav")
          : await openDrawer(page);
        await navigation
          .getByRole("link", { name: route.label, exact: true })
          .click();
        await expect(page).toHaveURL(route.path);
        await expect(page.getByRole("dialog")).not.toBeVisible();
        await expect(
          page.getByRole("heading", {
            name: route.heading,
            exact: true,
            level: 1,
          }),
        ).toBeVisible();
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expect(
          page.locator("main").getByText("Coming soon", { exact: true }),
        ).toHaveCount(0);
        await expectNoHorizontalOverflow(page);
      }

      const navigation = isDesktop
        ? page.locator("nav.header-desktop-nav")
        : await openDrawer(page);
      await expectNoHorizontalOverflow(page);
      for (const label of account.upcoming) {
        const row = navigation
          .locator("span")
          .filter({ hasText: label })
          .filter({
            has: page.getByText("Coming soon", { exact: true }),
          });
        await expect(row).toContainText(label);
        await expect(
          row.getByText("Coming soon", { exact: true }),
        ).toBeVisible();
        await expect(row).not.toHaveAttribute("href");
        await expect(row).not.toHaveAttribute("tabindex");
        await expect(
          row.locator(
            'a, button, input, select, textarea, [tabindex], [contenteditable="true"]',
          ),
        ).toHaveCount(0);
        const currentUrl = page.url();
        await row.click();
        await expect(page).toHaveURL(currentUrl);
        if (!isDesktop) {
          await expect(page.getByRole("dialog")).toBeVisible();
        }
      }
      if (!isDesktop) {
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).not.toBeVisible();
      }
    });
  }
}
