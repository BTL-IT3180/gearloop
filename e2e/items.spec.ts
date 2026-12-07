import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

async function signIn(page: Page, email: string, password = "demo123") {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

test("redirects unauthenticated visitors from owner item pages and returns 401 on /api/items", async ({
  page,
}) => {
  await page.goto("/items/new");
  await expect(page).toHaveURL(/\/login/);

  await page.goto("/my-items");
  await expect(page).toHaveURL(/\/login/);

  const getRes = await page.request.get("/api/items");
  expect(getRes.status()).toBe(401);
  expect((await getRes.json()).code).toBe("ERR-SYS-003");

  const postRes = await page.request.post("/api/items", { data: {} });
  expect(postRes.status()).toBe(401);
  expect((await postRes.json()).code).toBe("ERR-SYS-003");
});

test("blocks RENTER from accessing owner item pages and creating items", async ({
  page,
}) => {
  await signIn(page, "an@gearloop.local");

  await page.goto("/items/new");
  await expect(
    page.getByText("Bạn không có quyền thực hiện thao tác này."),
  ).toBeVisible();

  await page.goto("/my-items");
  await expect(
    page.getByText("Bạn không có quyền thực hiện thao tác này."),
  ).toBeVisible();

  const postRes = await page.request.post("/api/items", {
    data: { title: "Unauthorized item" },
  });
  expect(postRes.status()).toBe(403);
  expect((await postRes.json()).code).toBe("ERR-USR-008");
});

test("OWNER validates deposit range, publishes a new item, and sees it in /my-items", async ({
  page,
}) => {
  const uniqueTitle = `E2E Gimbal ${randomUUID().slice(0, 8)}`;
  const prisma = new PrismaClient();

  try {
    await signIn(page, "mai@gearloop.local");
    await page.goto("/items/new");

    await expect(
      page.getByRole("heading", { name: "Đăng tin cho thuê thiết bị" }),
    ).toBeVisible();

    await page.getByLabel("Tiêu đề thiết bị").fill(uniqueTitle);
    await page
      .getByLabel(/Mô tả & tình trạng thiết bị/)
      .fill("Gimbal chống rung 3 trục kèm hộp cứng, hoạt động ổn định.");
    await page.getByLabel("Giá thuê / ngày (VND)").fill("250000");
    await page.getByLabel("Giá trị thay thế (VND)").fill("12000000");
    await page.getByLabel("Mức cọc (%)").fill("60");
    await page.getByLabel("URL ảnh 1").fill("/images/camera.jpg");
    await page.getByLabel("Từ ngày (khung 1)").fill("2030-08-01");
    await page.getByLabel("Đến ngày (khung 1)").fill("2030-08-03");

    // First submit with invalid deposit (60% > 50% cap) -> ERR-USR-014 and input preserved.
    await page.getByRole("button", { name: "Xuất bản tin" }).click();
    await expect(page.locator("form [role=alert]")).toHaveText(
      "Mức cọc phải từ 20% đến 50% giá trị kê khai.",
    );
    await expect(page.getByLabel("Tiêu đề thiết bị")).toHaveValue(uniqueTitle);

    // Fix deposit to 30% and publish successfully.
    await page.getByLabel("Mức cọc (%)").fill("30");
    await page.getByRole("button", { name: "Xuất bản tin" }).click();

    await expect(page).toHaveURL(/\/my-items/);
    await expect(
      page.getByRole("heading", { name: uniqueTitle }),
    ).toBeVisible();
    await expect(page.getByText("3 ngày").first()).toBeVisible();
  } finally {
    const created = await prisma.item.findFirst({
      where: { title: uniqueTitle },
      select: { id: true },
    });
    if (created) {
      await prisma.calendarDay.deleteMany({ where: { itemId: created.id } });
      await prisma.depositPolicy.deleteMany({ where: { itemId: created.id } });
      await prisma.rateTier.deleteMany({ where: { itemId: created.id } });
      await prisma.itemPhoto.deleteMany({ where: { itemId: created.id } });
      await prisma.item.delete({ where: { id: created.id } });
    }
    await prisma.$disconnect();
  }
});
