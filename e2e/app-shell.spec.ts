import { expect, test, type Page } from "@playwright/test";

const SONY = "Máy ảnh Sony A7 III + lens 28-70mm";
const TENT = "Lều cắm trại 4 người";
const SEEDED_ITEMS = [
  SONY,
  "Máy quay DJI Osmo Pocket 3",
  TENT,
  "Bếp du lịch + bình gas mini",
];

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

async function openMenuDrawer(page: Page) {
  const menu = page.getByRole("button", { name: "Mở menu", exact: true });
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    if (!(await dialog.isVisible())) {
      await menu.click();
    }
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return { menu, dialog };
}

test("submits a real Sony A7 search with Enter and opens its detail", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "Tìm thiết bị" });
  await expect(search).toHaveAttribute("maxlength", "100");
  await search.fill("Sony A7");
  await search.press("Enter");

  await expect(page).toHaveURL(/\/items\?/);
  const url = new URL(page.url());
  expect(url.pathname).toBe("/items");
  expect(url.searchParams.get("q")).toBe("Sony A7");
  expect(url.searchParams.get("categoryId")).toBeNull();
  expect(url.searchParams.get("sort")).toBeNull();
  expect(url.searchParams.get("page")).toBeNull();
  await expect(search).toHaveValue("Sony A7");
  await expect(page.getByLabel("Từ khóa", { exact: true })).toHaveValue(
    "Sony A7",
  );
  await expect(page.getByRole("link", { name: SONY, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: TENT, exact: true })).toHaveCount(0);

  await page.getByRole("link", { name: SONY, exact: true }).click();
  await expect(page).toHaveURL(/\/items\/\d+$/);
  await expect(
    page.getByRole("heading", { name: SONY, exact: true, level: 1 }),
  ).toBeVisible();
});

test("submits a no-result search with the button and recovers by clearing filters", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("searchbox", { name: "Tìm thiết bị" })
    .fill("khôngcókếtquả");
  await page.getByRole("button", { name: "Tìm thiết bị", exact: true }).click();

  await expect(page).toHaveURL(/\/items\?/);
  expect(new URL(page.url()).searchParams.get("q")).toBe("khôngcókếtquả");
  await expect(
    page.getByRole("heading", { name: "Chưa có tin nào phù hợp" }),
  ).toBeVisible();
  await expect(page.getByText("Coming soon", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Từ khóa", { exact: true })).toHaveValue(
    "khôngcókếtquả",
  );

  await page.getByRole("link", { name: "Xóa bộ lọc", exact: true }).click();
  await expect(page).toHaveURL("/items");
  await expect(page.getByLabel("Từ khóa", { exact: true })).toHaveValue("");
  for (const title of SEEDED_ITEMS) {
    await expect(
      page.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
  }
});

test("treats blank and whitespace searches as fresh unfiltered inventory", async ({
  page,
}) => {
  for (const keyword of ["", "   "]) {
    await page.goto(
      "/items?q=Sony+A7&categoryId=1&sort=price_desc&page=2&pageSize=1",
    );
    const search = page.getByRole("searchbox", { name: "Tìm thiết bị" });
    await search.fill(keyword);
    await search.press("Enter");

    await expect(page).toHaveURL(/\/items\?/);
    const url = new URL(page.url());
    expect(url.pathname).toBe("/items");
    expect(url.searchParams.get("q")?.trim() ?? "").toBe("");
    for (const staleParam of ["categoryId", "sort", "page", "pageSize"]) {
      expect(url.searchParams.get(staleParam)).toBeNull();
    }
    for (const title of SEEDED_ITEMS) {
      await expect(
        page.getByRole("link", { name: title, exact: true }),
      ).toBeVisible();
    }
  }
});

test("opens the camera category with its numeric listing filter", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("link", { name: "Máy ảnh & quay phim", exact: true })
    .click();

  await expect(page).toHaveURL(/\/items\?/);
  const url = new URL(page.url());
  expect(url.pathname).toBe("/items");
  expect(url.searchParams.get("categoryId")).toMatch(/^\d+$/);
  expect(url.searchParams.get("q")).toBeNull();
  await expect(page.getByLabel("Danh mục", { exact: true })).toHaveValue(
    url.searchParams.get("categoryId")!,
  );
  await expect(page.getByRole("link", { name: SONY, exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Máy quay DJI Osmo Pocket 3", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: TENT, exact: true })).toHaveCount(0);
});

test("keeps the landing guide, deposit explanation and browse destination live", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("link", { name: "Cách thuê thiết bị", exact: true })
    .click();
  await expect(page).toHaveURL(/\/#cach-hoat-dong$/);
  await expect(page.locator("#cach-hoat-dong")).toBeVisible();
  await expect(page.locator("#tien-coc")).toBeVisible();

  await page
    .getByRole("link", { name: "Khám phá thiết bị", exact: true })
    .click();
  await expect(page).toHaveURL("/items");
  await expect(
    page.getByRole("heading", { name: "Tin cho thuê", level: 1 }),
  ).toBeVisible();
});
test("keeps future rental features informational rather than actionable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const futureFeatures = page.getByRole("region", {
    name: "Các bước tiếp theo của GearLoop",
  });
  await expect(futureFeatures.getByRole("listitem")).toHaveCount(3);
  await expect(
    futureFeatures.getByText("Coming soon", { exact: true }),
  ).toHaveCount(3);
  await expect(
    futureFeatures.locator("a, button, input, select, textarea, [tabindex]"),
  ).toHaveCount(0);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`keeps home, results and detail usable at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
    await expectNoHorizontalOverflow(page);

    const search = page.getByRole("searchbox", { name: "Tìm thiết bị" });
    const submit = page.getByRole("button", {
      name: "Tìm thiết bị",
      exact: true,
    });
    await search.focus();
    await expect(search).toBeFocused();
    await expect(search).toBeInViewport({ ratio: 1 });
    await expect(submit).toBeInViewport({ ratio: 1 });
    await search.fill("Sony A7");
    await search.press("Enter");

    await expect(page).toHaveURL(/\/items\?/);
    await expectNoHorizontalOverflow(page);
    await page.getByRole("link", { name: SONY, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: SONY, exact: true, level: 1 }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const bookingLink = page.getByRole("link", {
      name: "Đăng nhập để đặt thuê",
      exact: true,
    });
    await bookingLink.scrollIntoViewIfNeeded();
    await expect(bookingLink).toBeInViewport({ ratio: 1 });

    if (viewport.width >= 1024) {
      await expect(page.getByRole("button", { name: "Mở menu", exact: true })).not.toBeVisible();
      await expect(page.locator("nav.header-desktop-nav")).toBeVisible();
    } else {
      const { menu, dialog } = await openMenuDrawer(page);
      await expectNoHorizontalOverflow(page);
      await page.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await expect(menu).toBeFocused();
    }
  });
}

test("ignores role preview cookies without a real login", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "gearloop_preview_role",
      value: "ADMIN",
      domain: "127.0.0.1",
      path: "/",
    },
  ]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const { dialog } = await openMenuDrawer(page);
  await expect(
    page.getByRole("heading", { name: "Khám phá cùng GearLoop" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Khiếu nại", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});

test("mobile navigation is usable without horizontal page overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expectNoHorizontalOverflow(page);
  const { dialog } = await openMenuDrawer(page);
  await dialog.getByRole("link", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/login");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`keeps login validation and credentials usable at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/login");
    const password = page.getByLabel("Mật khẩu", { exact: true });
    await page
      .getByLabel("Email", { exact: true })
      .fill("missing@gearloop.local");
    await password.fill("incorrect");
    await page
      .getByRole("button", { name: "Hiện mật khẩu", exact: true })
      .click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Ẩn mật khẩu", exact: true }).click();
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(
      page.getByRole("form", { name: "Đăng nhập" }).getByRole("alert"),
    ).toBeVisible();
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
      "missing@gearloop.local",
    );
    await expect(password).toHaveValue("incorrect");
    await expectNoHorizontalOverflow(page);
  });
}

test("signs out from the mobile drawer and clears the real session", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("mai@gearloop.local");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
  await page.getByRole("button", { name: "Mở menu", exact: true }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("link", { name: "Thiết bị của tôi" }),
  ).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Đăng xuất", exact: true })
    .click();
  await expect(page).toHaveURL("/");
  await expect(page.locator(".account-identity")).toHaveCount(0);
  expect(await (await page.request.get("/api/auth/session")).json()).toBeNull();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("returns a real 404 and offers a working way home", async ({ page }) => {
  const response = await page.goto("/page-that-does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Trang bạn tìm không có ở đây." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Về trang chủ", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Thuê thiết bị, đừng mua hẳn." }),
  ).toBeVisible();
});
