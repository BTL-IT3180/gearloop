import { expect, test, type Page } from "@playwright/test";
import { signOutViaAccountMenu } from "./helpers/navbar";

// #279: lớp middleware (ADR-007) phải từ chối giống lớp API/service.
const guardedPages = ["/disputes", "/disputes/1", "/admin/users", "/admin/items", "/admin/audit-logs"];
const forbiddenHeading = "Bạn không có quyền truy cập trang này.";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

for (const account of [
  { role: "RENTER", email: "an@gearloop.local" },
  { role: "OWNER", email: "mai@gearloop.local" },
]) {
  test(`${account.role} gets HTTP 403 ERR-USR-008 on every admin and dispute route`, async ({ page }) => {
    await signIn(page, account.email);

    for (const path of guardedPages) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(403);
      await expect(page).toHaveURL(path);
      await expect(page.getByRole("heading", { name: forbiddenHeading, level: 1 })).toBeVisible();
      await expect(page.getByRole("link", { name: "Về trang chủ" })).toBeVisible();
    }

    const roleGatedChecks =
      account.role === "RENTER"
        ? [{ path: "/requests", requiredRoleLabel: "chủ thiết bị" }]
        : [
            { path: "/vouchers", requiredRoleLabel: "người thuê" },
            { path: "/bookings", requiredRoleLabel: "người thuê" },
          ];
    for (const check of roleGatedChecks) {
      await page.goto(check.path);
      await expect(page).toHaveURL(check.path);
      await expect(page.getByRole("heading", { name: forbiddenHeading, level: 1 })).toBeVisible();
      await expect(
        page.getByText(
          `Trang này chỉ dành cho ${check.requiredRoleLabel}. Bạn có thể quay lại trang chủ.`,
        ),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: "Về trang chủ" })).toBeVisible();
      await expect(page.getByText("ERR-USR-008")).toHaveCount(0);
    }

    const api = await page.request.get("/api/admin/users");
    expect(api.status()).toBe(403);
    expect(await api.json()).toMatchObject({ code: "ERR-USR-008" });
  });
}

test("signed-out visitors are sent to login and admin APIs answer 401", async ({ page }) => {
  for (const path of guardedPages) {
    await page.goto(path);
    await expect(page).toHaveURL("/login");
  }
  const api = await page.request.get("/api/admin/users");
  expect(api.status()).toBe(401);
  expect(await api.json()).toMatchObject({ code: "ERR-SYS-003" });
});

test("admin passes the guard, and the next request after logout is blocked", async ({ page }) => {
  await signIn(page, "admin@gearloop.local");
  for (const path of ["/disputes", "/admin/users", "/admin/items", "/admin/audit-logs"]) {
    expect((await page.goto(path))?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { name: forbiddenHeading })).toHaveCount(0);
  }
  expect((await page.request.get("/api/admin/users")).status()).toBe(200);

  await page.goto("/deposits");
  await expect(page).toHaveURL("/deposits");
  await expect(page.getByRole("heading", { name: forbiddenHeading, level: 1 })).toBeVisible();
  await expect(
    page.getByText("Trang này chỉ dành cho chủ thiết bị hoặc người thuê. Bạn có thể quay lại trang chủ."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Về trang chủ" })).toBeVisible();
  await expect(page.getByText("ERR-USR-008")).toHaveCount(0);

  await signOutViaAccountMenu(page);
  await expect(page).toHaveURL("/");

  const api = await page.request.get("/api/admin/users");
  expect(api.status()).toBe(401);
  expect(await api.json()).toMatchObject({ code: "ERR-SYS-003" });
  await page.goto("/admin/users");
  await expect(page).toHaveURL("/login");
});
