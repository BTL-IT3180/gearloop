import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

function dayAfter(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const TEST_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

async function publishItem(page: Page, title: string, from: string, to: string) {
  await page.goto("/items/new");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Tiêu đề thiết bị").fill(title);
  await page.getByLabel(/Mô tả chi tiết/).fill("Máy ảnh mẫu để thử cảnh báo tìm kiếm.");
  await page.getByLabel(/Tình trạng thiết bị/).fill("Hoạt động bình thường.");
  await page.getByLabel("Giá thuê/ngày").fill("250000");
  await page.getByLabel("Giá trị thay thế (VND)").fill("10000000");
  await page.getByLabel("Mức cọc (%)").fill("30");
  await page.getByLabel(/Tải ảnh thiết bị/).setInputFiles({
    name: "camera.png",
    mimeType: "image/png",
    buffer: TEST_PNG_BUFFER,
  });
  await expect(page.getByRole("button", { name: "Xóa ảnh 1" })).toBeVisible({
    timeout: 10_000,
  });
  await page.getByLabel("Từ ngày (khung 1)").fill(from);
  await page.getByLabel("Đến ngày (khung 1)").fill(to);
  const posted = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/api/items",
  );
  await page.getByRole("button", { name: "Xuất bản tin", exact: true }).click();
  const res = await posted;
  expect(res.ok(), await res.text()).toBe(true);
  const { data } = (await res.json()) as { data: { id: number } };
  expect(data.id).toBeGreaterThan(0);
  await expect(page).toHaveURL(/\/my-items/);
  return { id: data.id, submitted: res.request().postDataJSON() as Record<string, unknown> };
}

test("US-014: publication triggers one alert; updating and unsubscribing never deliver another", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(100_000);
  const db = new PrismaClient();
  const keyword = `AlertPublish-${randomUUID().slice(0, 8)}`;
  const [shortTitle, matchingTitle, laterTitle] = ["short", "matching", "later"].map(
    (suffix) => `${keyword} ${suffix}`,
  );
  const [from, to] = [dayAfter(14), dayAfter(16)];
  const renterEmail = "an@gearloop.local";
  const ownerEmail = "mai@gearloop.local";
  const ownerContext = await browser.newContext({ baseURL });
  let renterId: number | undefined;

  try {
    renterId = (await db.user.findUniqueOrThrow({ where: { email: renterEmail } })).id;
    const ownerPage = await ownerContext.newPage();
    await signIn(page, renterEmail);
    await page.goto(`/items?q=${encodeURIComponent(keyword)}&from=${from}&to=${to}`);
    await expect(page.getByText("Chưa có tin nào phù hợp")).toBeVisible();
    await page.getByRole("checkbox", { name: /Tôi đồng ý lưu bộ lọc/ }).check();
    await page.getByRole("button", { name: "Theo dõi tìm kiếm này" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Đã lưu theo dõi tìm kiếm cho ngày thuê" }),
    ).toBeVisible();
    const { id: alertId } = await db.savedSearchAlert.findFirstOrThrow({
      where: { renterId, query: keyword },
    });
    const notifications = (itemId: number) =>
      db.notification.findMany({
        where: { userId: renterId, code: "NTF-014", itemId },
        select: { id: true },
      });

    await signIn(ownerPage, ownerEmail);

    // Run the real publication route. Do not seed items or call the matcher in the test.
    const { id: shortId } = await publishItem(ownerPage, shortTitle, from, from);
    expect(await notifications(shortId)).toHaveLength(0);
    const { id: matchingId, submitted } = await publishItem(ownerPage, matchingTitle, from, to);
    await expect.poll(() => notifications(matchingId)).toHaveLength(1);
    const original = await notifications(matchingId);

    // A real update runs matching again without duplicating either record.
    const patched = await ownerPage.request.patch(`/api/items/${matchingId}`, {
      data: { description: "Cập nhật mô tả máy ảnh kiểm thử." },
    });
    expect(patched.ok(), await patched.text()).toBe(true);
    expect(await notifications(matchingId)).toEqual(original);
    expect(await db.savedSearchAlertDelivery.count({ where: { alertId, itemId: matchingId } })).toBe(1);

    await page.goto("/notifications");
    const notice = page.getByRole("option", { name: matchingTitle });
    await expect(notice).toHaveCount(1);
    await notice.click();
    const itemLink = page.getByRole("link", { name: "Xem thiết bị", exact: true });
    await expect(itemLink).toHaveAttribute("href", `/items/${matchingId}`);
    await itemLink.click();
    await expect(page).toHaveURL(`/items/${matchingId}`);
    await expect(page.getByRole("heading", { name: matchingTitle, exact: true })).toBeVisible({ timeout: 20_000 });

    await page.goto("/notifications#saved-alerts");
    await expect(
      page.getByRole("tab", { name: "Tìm kiếm đang theo dõi", selected: true }),
    ).toBeVisible();
    const alert = page.getByTestId(`saved-alert-${alertId}`);
    await expect(alert).toBeVisible();
    await alert.getByRole("button", { name: "Hủy theo dõi" }).click();
    await alert.getByRole("button", { name: "Xác nhận hủy" }).click();
    await expect(alert).toHaveCount(0);
    expect(await db.savedSearchAlert.count({ where: { id: alertId } })).toBe(0);

    // Reuse the eligible request through the authenticated route after unsubscribe.
    const later = await ownerPage.request.post("/api/items", {
      data: { ...submitted, title: laterTitle },
    });
    expect(later.ok(), await later.text()).toBe(true);
    const { data: { id: laterId } } = (await later.json()) as { data: { id: number } };
    expect(await notifications(laterId)).toHaveLength(0);
    expect(await notifications(matchingId)).toEqual(original);
    await page.goto("/notifications");
    await expect(notice).toHaveCount(1);
    await expect(page.getByRole("option", { name: laterTitle })).toHaveCount(0);
  } finally {
    try {
      if (renterId !== undefined) {
        await db.savedSearchAlert.deleteMany({ where: { renterId, query: keyword } });
      }
      const items = await db.item.findMany({
        where: { owner: { email: ownerEmail }, title: { in: [shortTitle, matchingTitle, laterTitle] } },
        select: { id: true },
      });
      if (items.length) {
        const id = { in: items.map((item) => item.id) };
        await db.$transaction([
          db.savedSearchAlertDelivery.deleteMany({ where: { itemId: id } }),
          db.notification.deleteMany({ where: { itemId: id, code: "NTF-014" } }),
          db.itemPickupPoint.deleteMany({ where: { itemId: id } }),
          db.calendarDay.deleteMany({ where: { itemId: id } }),
          db.depositPolicy.deleteMany({ where: { itemId: id } }),
          db.rateTier.deleteMany({ where: { itemId: id } }),
          db.itemPhoto.deleteMany({ where: { itemId: id } }),
          db.item.deleteMany({ where: { id } }),
        ]);
      }
    } finally {
      await Promise.all([ownerContext.close(), db.$disconnect()]);
    }
  }
});
