import { expect, test, type Page } from "@playwright/test";
import { formatDayRange, formatVnd } from "../src/features/items/format";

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

function dateNumber(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return Date.UTC(year, month - 1, date);
}

function availabilityWindowCovers(
  window: string,
  startDate: string,
  endDate: string,
) {
  const dates = window.match(/\d{2}\/\d{2}\/\d{4}/g);
  if (!dates?.length) return false;

  const toDateNumber = (value: string) => {
    const [day, month, year] = value.split("/").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  const from = dates[0];
  const to = dates[dates.length - 1];
  return (
    from !== undefined &&
    to !== undefined &&
    toDateNumber(from) <= dateNumber(startDate) &&
    dateNumber(endDate) <= toDateNumber(to)
  );
}

async function readAvailabilityWindows(page: Page) {
  const heading = page.getByRole("heading", {
    name: "Khung ngày còn trống",
    exact: true,
  });
  await expect(heading).toBeVisible();
  const availabilityCard = heading.locator("xpath=ancestor::div[.//ul][1]");
  return availabilityCard.getByRole("listitem").allTextContents();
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

test("submits a real booking and reloads its order, calendar, and deposit ledger @real-booking", async ({
  page,
}) => {
  await signIn(page);
  await page
    .getByRole("searchbox", { name: "Tìm thiết bị" })
    .fill("Sony A7");
  await page
    .getByRole("button", { name: "Tìm thiết bị", exact: true })
    .click();
  await page.getByRole("link", { name: SONY, exact: true }).click();
  await expect(page).toHaveURL(/\/items\/\d+$/);

  const itemId = Number(new URL(page.url()).pathname.split("/").pop());
  const startDate = utcDateAfter(30);
  const endDate = utcDateAfter(31);
  const expectedRange = formatDayRange(startDate, endDate);
  const beforeWindows = await readAvailabilityWindows(page);
  expect(
    beforeWindows.some((window) =>
      availabilityWindowCovers(window, startDate, endDate),
    ),
  ).toBe(true);

  await page.getByLabel("Ngày bắt đầu", { exact: true }).fill(startDate);
  await page.getByLabel("Ngày kết thúc", { exact: true }).fill(endDate);
  const submit = page.getByRole("button", {
    name: "Gửi yêu cầu đặt thuê",
    exact: true,
  });
  const bookingResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/bookings") &&
      response.request().method() === "POST",
  );
  await submit.click();

  const bookingResponse = await bookingResponsePromise;
  const responseBody = (await bookingResponse.json()) as {
    data?: {
      id: number;
      itemId: number;
      status: string;
      startDate: string;
      endDate: string;
      depositVnd: number;
    };
    error?: string;
  };
  expect(bookingResponse.status(), JSON.stringify(responseBody)).toBe(200);
  if (!responseBody.data) {
    throw new Error("POST /api/bookings succeeded without returning booking data.");
  }

  const booking = responseBody.data;
  expect(booking.itemId).toBe(itemId);
  expect(booking.status).toBe("DEPOSIT_HELD");
  expect(booking.startDate.slice(0, 10)).toBe(startDate);
  expect(booking.endDate.slice(0, 10)).toBe(endDate);
  expect(booking.depositVnd).toBeGreaterThan(0);
  await expect(
    page.getByText(`Đã gửi yêu cầu đặt thuê #${booking.id}`, { exact: true }),
  ).toBeVisible();

  await page.goto("/bookings");
  await page.reload();
  const bookingCard = page.locator(`#booking-${booking.id}`);
  await expect(bookingCard).toBeVisible();
  await expect(bookingCard).toContainText(expectedRange);
  await expect(bookingCard).toContainText("Chờ duyệt (đã giữ cọc)");
  await expect(bookingCard).toContainText(formatVnd(booking.depositVnd));

  await page.goto("/items/" + booking.itemId);
  await page.reload();
  const afterWindows = await readAvailabilityWindows(page);
  expect(
    afterWindows.some((window) =>
      availabilityWindowCovers(window, startDate, endDate),
    ),
  ).toBe(false);

  await page.goto("/deposits");
  await page.reload();
  const ledger = page.getByRole("table", {
    name: `Lịch sử cọc của lượt thuê #${booking.id}`,
  });
  await expect(ledger).toBeVisible();
  const holdRow = ledger.getByRole("row").filter({ hasText: "Giữ cọc" });
  await expect(holdRow).toContainText("Giữ cọc");
  await expect(holdRow).toContainText(formatVnd(booking.depositVnd));
});
