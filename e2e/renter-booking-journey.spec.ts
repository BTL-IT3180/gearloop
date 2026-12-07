import { expect, test, type Page } from "@playwright/test";

const SONY = "Máy ảnh Sony A7 III + lens 28-70mm";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("an@gearloop.local");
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

function utcDateAfter(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`keeps booking validation and submission state usable at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await signIn(page);
    await page
      .getByRole("searchbox", { name: "Tìm thiết bị" })
      .fill("Sony A7");
    await page
      .getByRole("button", { name: "Tìm thiết bị", exact: true })
      .click();
    await page.getByRole("link", { name: SONY, exact: true }).click();
    await expect(page).toHaveURL(/\/items\/\d+$/);

    const startDate = utcDateAfter(30);
    const endDate = utcDateAfter(31);
    const startInput = page.getByLabel("Ngày bắt đầu", { exact: true });
    const endInput = page.getByLabel("Ngày kết thúc", { exact: true });
    await page.waitForLoadState("networkidle");
    await startInput.fill(endDate);
    await expect(endInput).toHaveAttribute("min", endDate);
    await endInput.fill(startDate);
    await expect(endInput).toHaveValue(startDate);
    const submit = page.getByRole("button", {
      name: "Gửi yêu cầu đặt thuê",
      exact: true,
    });
    const bookingForm = page.locator("form").filter({ has: submit });
    const formError = bookingForm.getByRole("alert");
    await submit.click();
    await expect(formError).toHaveText(
      "Ngày kết thúc phải sau ngày bắt đầu.",
    );
    await expectNoHorizontalOverflow(page);

    await startInput.fill(startDate);
    await expect(endInput).toHaveAttribute("min", startDate);
    await endInput.fill(endDate);
    await expect(page.getByText("Ước tính tiền thuê (2 ngày)")).toBeVisible();
    let releaseRequest!: () => void;
    const requestGate = new Promise<void>((resolve) => { releaseRequest = resolve; });
    await page.route("**/api/bookings", async (route) => {
      await requestGate;
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error:
            "Khung ngày bạn chọn đã có người đặt. Vui lòng chọn khung ngày khác.",
        }),
      });
    });
    try {
      await submit.click();
      await expect(submit).toBeDisabled();
      await expect(submit).toHaveAttribute("aria-busy", "true");
    } finally {
      releaseRequest();
    }
    await expect(formError).toHaveText(
      "Khung ngày bạn chọn đã có người đặt. Vui lòng chọn khung ngày khác.",
    );
    await expect(submit).toBeEnabled();
    await expect(submit).not.toHaveAttribute("aria-busy", "true");
    await expect(startInput).toHaveValue(startDate);
    await expect(endInput).toHaveValue(endDate);
    await expectNoHorizontalOverflow(page);
  });
}
