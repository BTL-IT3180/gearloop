import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

for (const width of [390, 1440]) {
  test(`audit filters, CSV and older pages at ${width}px (#443)`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    const db = new PrismaClient();
    const action = `a443.${width}.${randomUUID()}`;
    const date = "2026-12-18";
    const readRows = (response: import("@playwright/test").Response, pageTwo = false) => {
      const url = new URL(response.url());
      const params = url.searchParams;
      return response.ok() && url.pathname === "/api/admin/audit-logs"
        && params.get("from") === date && params.get("to") === date
        && params.get("action") === action && params.has("beforeId") === pageTwo;
    };
    try {
      const fixtures = await db.auditLog.createManyAndReturn({
        data: Array.from({ length: 105 }, (_, i) => ({
          action, entity: "Booking", entityId: String(i),
          createdAt: new Date("2026-12-18T12:00:00.000Z"),
        })),
        select: { id: true },
      });
      const expectedIds = fixtures.map(({ id }) => id).sort((a, b) => b - a)
        .map((id) => `audit-entry-${id}`);
      await db.auditLog.createMany({ data: [
        { action, entity: "Booking", entityId: "excluded-date", createdAt: new Date("2026-12-17T12:00:00.000Z") },
        { action: `${action}.other`, entity: "Booking", entityId: "excluded-action", createdAt: new Date("2026-12-18T12:00:00.000Z") },
        { action: "booking.approve", entity: "Booking", entityId: `approved-${action}`, createdAt: new Date("2026-12-18T12:00:00.000Z") },
      ] });
      await page.goto("/login");
      await page.getByLabel("Email", { exact: true }).fill("admin@gearloop.local");
      await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
      await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
      await expect(page).toHaveURL("/", { timeout: 15_000 });
      if (process.env.AUDIT_BASELINE_URL) {
        const before = await page.context().newPage();
        await before.setViewportSize({ width, height: 900 });
        await before.goto(`${process.env.AUDIT_BASELINE_URL}/admin/audit-logs`);
        await expect(before.locator("#audit-log-export-action")).toBeVisible({ timeout: 45_000 });
        const originalIds = await before.locator('[data-testid^="audit-entry-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
        await before.locator("#audit-log-export-from").fill("2026-12-18");
        await before.locator("#audit-log-export-to").fill("2026-12-18");
        await before.locator("#audit-log-export-action").fill(action);
        expect(await before.locator('[data-testid^="audit-entry-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")))).toEqual(originalIds);
        if (width < 1024) await before.locator("#audit-log-export-from").evaluate((element) => element.scrollIntoView({ block: "start", behavior: "instant" }));
        await before.screenshot({ path: testInfo.outputPath(`before-${width}.png`), fullPage: false });
        await before.close();
      }
      const initialList = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === "/api/admin/audit-logs" && url.searchParams.get("limit") === "101" && response.ok();
      });
      await page.goto("/admin/audit-logs");
      await initialList;
      await expect(page.getByRole("status")).toContainText("Trang 1");
      await page.locator("#audit-log-export-from").fill(date);
      await page.locator("#audit-log-export-to").fill(date);
      await Promise.all([
        page.waitForResponse((response) => readRows(response)),
        page.locator("#audit-log-export-action").fill(action),
      ]);
      await expect(page.locator("#audit-log-export-from")).toHaveValue(date);
      await expect(page.locator("#audit-log-export-to")).toHaveValue(date);
      await expect(page.getByRole("status")).toContainText("Trang 1 · 100 bản ghi");
      await expect(page.locator('[data-testid^="audit-entry-"]')).toHaveCount(100);
      await expect(page.getByRole("button", { name: "Đơn thuê", exact: true })).toBeVisible();
      await expect(page.locator('[data-testid^="audit-entry-"]').first()).toContainText("Đơn thuê");
      await expect(page.locator('[data-testid^="audit-entry-"]').first()).not.toContainText(action);
      await expect(page.getByText("#excluded-date", { exact: false })).toHaveCount(0);
      await expect(page.getByText("#excluded-action", { exact: false })).toHaveCount(0);
      if (width < 1024) await page.locator("#audit-log-export-from").evaluate((element) => element.scrollIntoView({ block: "start", behavior: "instant" }));
      await page.screenshot({ path: testInfo.outputPath(`filtered-${width}.png`), fullPage: false });
      const firstIds = await page.locator('[data-testid^="audit-entry-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
      await Promise.all([
        page.waitForResponse((response) => readRows(response, true)),
        page.getByRole("button", { name: "Trang sau", exact: true }).click(),
      ]);
      await expect(page.getByRole("status")).toContainText("Trang 2 · 5 bản ghi");
      const secondIds = await page.locator('[data-testid^="audit-entry-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
      expect([...firstIds, ...secondIds]).toEqual(expectedIds);
      await expect(page.getByRole("button", { name: "Trang sau", exact: true })).toBeDisabled();
      const download = page.waitForEvent("download");
      await page.getByTestId("audit-export-button").click();
      const file = await (await download).path();
      const csv = await (await import("node:fs/promises")).readFile(file!, "utf8");
      const csvIds = csv.trim().split("\r\n").slice(1).map((row) => `audit-entry-${row.split(",")[0]}`);
      expect(csvIds).toEqual(expectedIds);
      await page.getByRole("button", { name: "Trang trước", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("Trang 1 · 100 bản ghi");
      await page.locator("#audit-log-export-action").fill(`${action}.other`);
      await expect(page.getByRole("status")).toContainText("Trang 1 · 1 bản ghi");
      await page.locator("#audit-log-export-to").fill("2026-12-17");
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page.locator('[data-testid^="audit-entry-"]')).toHaveCount(0);
      await page.locator("#audit-log-export-to").fill("2026-12-18");
      await expect(page.getByRole("status")).toContainText("Trang 1 · 1 bản ghi");
      await expect(page.getByRole("button", { name: "Trang trước", exact: true })).toBeDisabled();
      await page.getByLabel("Tìm nhật ký", { exact: true }).fill("excluded-action");
      await expect(page.getByRole("status")).toContainText("Trang 1 · 1 bản ghi");
      await page.getByLabel("Tìm nhật ký", { exact: true }).fill("no-such-audit443");
      await expect(page.getByRole("status")).toContainText("Trang 1 · 0 bản ghi");
      await page.getByLabel("Tìm nhật ký", { exact: true }).fill("");
      await expect(page.getByRole("status")).toContainText("Trang 1 · 1 bản ghi");
      await page.locator("#audit-log-export-action").fill("Duyệt yêu cầu thuê");
      await page.getByLabel("Tìm nhật ký", { exact: true }).fill(`approved-${action}`);
      await expect(page.getByRole("status")).toContainText("Trang 1 · 1 bản ghi");
      await expect(page.getByText("Duyệt yêu cầu thuê", { exact: true })).toBeVisible();
      await expect(page.getByRole("main")).not.toContainText("booking.approve");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.getByRole("button", { name: "Tài khoản", exact: true }).click();
      await expect(page.getByRole("menuitem", { name: "Hồ sơ của tôi" })).toBeVisible();
      await page.keyboard.press("Escape");
      if (width < 1024) {
        await page.getByRole("button", { name: "Mở menu", exact: true }).click();
        await expect(page.getByRole("button", { name: "Đóng menu", exact: true })).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await page.getByRole("link", { name: "GearLoop, trang chủ", exact: true }).click();
      await expect(page).toHaveURL("/");
    } finally {
      await db.$disconnect();
    }
  });
}
