import type { Page } from "@playwright/test";

export async function signOutViaAccountMenu(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Tài khoản", exact: true }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất", exact: true }).click();
}
