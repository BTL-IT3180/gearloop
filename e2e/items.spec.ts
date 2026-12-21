import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const TEST_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function uploadTestItemPhoto(page: Page) {
  await page.getByLabel(/Tải ảnh thiết bị/).setInputFiles({
    name: "camera.png",
    mimeType: "image/png",
    buffer: TEST_PNG_BUFFER,
  });
  await expect(page.getByRole("button", { name: "Xóa ảnh 1" })).toBeVisible({
    timeout: 10_000,
  });
}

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
    page.getByRole("heading", { name: "Bạn không có quyền truy cập trang này." }),
  ).toBeVisible();

  await page.goto("/my-items");
  await expect(
    page.getByRole("heading", { name: "Bạn không có quyền truy cập trang này." }),
  ).toBeVisible();

  const postRes = await page.request.post("/api/items", {
    data: { title: "Unauthorized item" },
  });
  expect(postRes.status()).toBe(403);
  expect((await postRes.json()).code).toBe("ERR-USR-008");
});

test("OWNER validates, publishes, hides and restores an item", async ({ page, browser, baseURL }) => {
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
      .getByLabel(/Mô tả chi tiết/)
      .fill("Gimbal chống rung 3 trục kèm hộp cứng và dây sạc.");
    await page
      .getByLabel(/Tình trạng thiết bị/)
      .fill("Mới 98%, trục gimbal hoạt động ổn định, không va đập.");
    await page.getByLabel("Giá thuê / ngày (VND)").fill("250000");
    await page.getByLabel("Giá trị thay thế (VND)").fill("12000000");
    await page.getByLabel("Mức cọc (%)").fill("60");
    await uploadTestItemPhoto(page);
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
    const card = page.getByRole("article").filter({
      has: page.getByRole("heading", { name: uniqueTitle, exact: true }),
    });
    const status = card.getByRole("status");
    await expect(status).toHaveText("Đang mở");
    await expect(card.getByText("3 ngày", { exact: true })).toBeVisible();

    const guest = await browser.newPage({ baseURL });
    try {
      const searchUrl = `/items?q=${encodeURIComponent(uniqueTitle)}`;
      const result = guest.getByRole("link", { name: uniqueTitle, exact: true });
      await guest.goto(searchUrl);
      await expect(result).toBeVisible();
      const detailUrl = await result.getAttribute("href");
      if (!detailUrl) throw new Error("Public listing has no detail URL");

      await card.getByRole("button", { name: "Ẩn tin", exact: true }).click();
      await expect(status).toHaveText("Đã lưu trữ");

      await guest.reload();
      await expect(guest.getByRole("heading", { name: "Chưa có tin nào phù hợp" })).toBeVisible();
      await expect(result).toHaveCount(0);
      await guest.goto(detailUrl);
      await expect(guest.getByRole("heading", { name: "Trang bạn tìm không có ở đây." })).toBeVisible();

      await card.getByRole("button", { name: "Hiện lại", exact: true }).click();
      await expect(status).toHaveText("Đang mở");

      await guest.goto(searchUrl);
      await result.click();
      await expect(guest.getByRole("heading", { name: uniqueTitle, exact: true })).toBeVisible();
      await expect(
        guest.getByText("Mới 98%, trục gimbal hoạt động ổn định, không va đập."),
      ).toBeVisible();
    } finally {
      await guest.close();
    }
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

test("OWNER cannot archive an item with an APPROVED booking and sees why (#287)", async ({ page }) => {
  const prisma = new PrismaClient();
  const uniqueTitle = `E2E Archive Lock ${randomUUID().slice(0, 8)}`;
  let itemId: number | null = null;
  let bookingId: number | null = null;

  try {
    const [owner, renter, category] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: "mai@gearloop.local" }, select: { id: true } }),
      prisma.user.findUniqueOrThrow({ where: { email: "an@gearloop.local" }, select: { id: true } }),
      prisma.category.findFirstOrThrow({ orderBy: { id: "asc" }, select: { id: true } }),
    ]);
    const item = await prisma.item.create({
      data: {
        ownerId: owner.id,
        categoryId: category.id,
        title: uniqueTitle,
        replacementValueVnd: 12_000_000,
        photos: { create: [{ url: "/images/camera.jpg", isBaseline: true }] },
        rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 250_000 }] },
        depositPolicy: { create: { percent: 30 } },
      },
      select: { id: true },
    });
    itemId = item.id;
    const booking = await prisma.booking.create({
      data: {
        itemId: item.id,
        renterId: renter.id,
        startDate: new Date("2030-11-01T00:00:00.000Z"),
        endDate: new Date("2030-11-02T00:00:00.000Z"),
        status: "APPROVED",
        totalVnd: 500_000,
        depositVnd: 3_600_000,
      },
      select: { id: true },
    });
    bookingId = booking.id;
    await prisma.calendarDay.createMany({
      data: ["2030-11-01", "2030-11-02"].map((date) => ({
        itemId: item.id,
        date: new Date(`${date}T00:00:00.000Z`),
        kind: "BOOKED" as const,
        bookingId: booking.id,
      })),
    });

    await signIn(page, "mai@gearloop.local");
    await page.goto("/my-items");
    const card = page.getByRole("article").filter({
      has: page.getByRole("heading", { name: uniqueTitle, exact: true }),
    });
    await card.getByRole("button", { name: "Ẩn tin", exact: true }).click();

    await expect(card.getByRole("alert")).toHaveText(
      "Không thể ẩn tin đăng khi còn lượt thuê đang diễn ra.",
    );
    await expect(card.getByRole("status")).toHaveText("Đang mở");

    const after = await prisma.item.findUniqueOrThrow({
      where: { id: item.id },
      select: {
        status: true,
        bookings: { select: { status: true, totalVnd: true, depositVnd: true } },
        calendarDays: { orderBy: { date: "asc" }, select: { kind: true, bookingId: true } },
      },
    });
    expect(after).toEqual({
      status: "ACTIVE",
      bookings: [{ status: "APPROVED", totalVnd: 500_000, depositVnd: 3_600_000 }],
      calendarDays: [
        { kind: "BOOKED", bookingId: booking.id },
        { kind: "BOOKED", bookingId: booking.id },
      ],
    });
  } finally {
    if (itemId !== null) {
      await prisma.calendarDay.deleteMany({ where: { itemId } });
      if (bookingId !== null) await prisma.booking.delete({ where: { id: bookingId } });
      await prisma.depositPolicy.deleteMany({ where: { itemId } });
      await prisma.rateTier.deleteMany({ where: { itemId } });
      await prisma.itemPhoto.deleteMany({ where: { itemId } });
      await prisma.item.delete({ where: { id: itemId } });
    }
    await prisma.$disconnect();
  }
});

test("prevents duplicate item creation on rapid double submit (#329)", async ({ page }) => {
  const uniqueTitle = `E2E NoDup ${randomUUID().slice(0, 8)}`;
  const prisma = new PrismaClient();
  let postCount = 0;

  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/items"
    ) {
      postCount += 1;
    }
  });

  try {
    await signIn(page, "mai@gearloop.local");
    await page.goto("/items/new");

    await page.getByLabel("Tiêu đề thiết bị").fill(uniqueTitle);
    await page
      .getByLabel(/Mô tả chi tiết/)
      .fill("Thiết bị kiểm thử chống gửi trùng khi bấm đúp.");
    await page
      .getByLabel(/Tình trạng thiết bị/)
      .fill("Mới 99%, hoạt động đầy đủ chức năng.");
    await page.getByLabel("Giá thuê / ngày (VND)").fill("200000");
    await page.getByLabel("Giá trị thay thế (VND)").fill("10000000");
    await page.getByLabel("Mức cọc (%)").fill("30");
    await uploadTestItemPhoto(page);
    await page.getByLabel("Từ ngày (khung 1)").fill("2030-09-01");
    await page.getByLabel("Đến ngày (khung 1)").fill("2030-09-02");

    const createForm = page.locator("form").filter({
      has: page.getByRole("button", { name: "Xuất bản tin", exact: true }),
    });
    await createForm.evaluate((form) => {
      if (!(form instanceof HTMLFormElement)) {
        throw new Error("Expected form element");
      }
      form.requestSubmit();
      form.requestSubmit();
    });

    await expect(page).toHaveURL(/\/my-items/, { timeout: 15_000 });
    expect(postCount).toBe(1);
    expect(await prisma.item.count({ where: { title: uniqueTitle } })).toBe(1);
  } finally {
    const createdItems = await prisma.item.findMany({
      where: { title: uniqueTitle },
      select: { id: true },
    });
    const itemIds = createdItems.map((item) => item.id);
    if (itemIds.length > 0) {
      await prisma.itemPickupPoint.deleteMany({ where: { itemId: { in: itemIds } } });
      await prisma.calendarDay.deleteMany({ where: { itemId: { in: itemIds } } });
      await prisma.depositPolicy.deleteMany({ where: { itemId: { in: itemIds } } });
      await prisma.rateTier.deleteMany({ where: { itemId: { in: itemIds } } });
      await prisma.itemPhoto.deleteMany({ where: { itemId: { in: itemIds } } });
      await prisma.item.deleteMany({ where: { id: { in: itemIds } } });
    }
    await prisma.$disconnect();
  }
});

test("shows inline errors per field and blocks invalid date ranges client-side (#434)", async ({
  page,
}) => {
  let postCount = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/items"
    ) {
      postCount += 1;
    }
  });

  await signIn(page, "mai@gearloop.local");
  await page.goto("/items/new");

  const createForm = page.locator("form").filter({
    has: page.getByRole("button", { name: "Xuất bản tin", exact: true }),
  });

  await page.getByRole("button", { name: "Xuất bản tin", exact: true }).click();
  expect(postCount).toBe(0);

  const summaryAlert = createForm.locator("[role=alert]");
  await expect(summaryAlert).toBeVisible();

  const alertBeforeTitle = await createForm.evaluate((form) => {
    const alert = form.querySelector("[role=alert]");
    const titleInput = form.querySelector("#title");
    if (!alert || !titleInput) return false;
    return Boolean(
      alert.compareDocumentPosition(titleInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
  expect(alertBeforeTitle).toBe(true);

  await expect(page.getByLabel("Tiêu đề thiết bị")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel("Tiêu đề thiết bị")).toBeFocused();
  await expect(page.getByLabel(/Mô tả chi tiết/)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel(/Tình trạng thiết bị/)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel("Giá thuê / ngày (VND)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel("Giá trị thay thế (VND)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel(/Tải ảnh thiết bị/)).toHaveAttribute(
    "aria-invalid",
    "true",
  );

  await page.getByLabel("Từ ngày (khung 1)").fill("2030-08-10");
  await page.getByLabel("Đến ngày (khung 1)").fill("2030-08-05");
  await page.getByRole("button", { name: "Xuất bản tin", exact: true }).click();

  expect(postCount).toBe(0);
  const endDateInput = page.getByLabel("Đến ngày (khung 1)");
  await expect(endDateInput).toHaveAttribute("aria-invalid", "true");
  const endDateErrorId = await endDateInput.getAttribute("aria-describedby");
  expect(endDateErrorId).toBeTruthy();
  await expect(page.locator(`[id="${endDateErrorId}"]`)).toHaveText(
    "Ngày kết thúc không được trước ngày bắt đầu.",
  );
});

test("autosaves draft across reload and confirms leaving dirty form (#435)", async ({
  page,
}) => {
  const draftTitle = `E2E Draft ${randomUUID().slice(0, 8)}`;
  const draftDesc = "Mô tả thử nghiệm khôi phục nháp sau khi tải lại trang.";

  await signIn(page, "mai@gearloop.local");
  await page.goto("/items/new");

  // Clean form leaves immediately without confirmation dialog.
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(page).toHaveURL(/\/my-items/);

  try {
    await page.goto("/items/new");
    await page.getByLabel("Tiêu đề thiết bị").fill(draftTitle);
    await page.getByLabel(/Mô tả chi tiết/).fill(draftDesc);
    await page.getByLabel("Giá thuê / ngày (VND)").fill("310000");

    await expect(page.getByText(/Đã tự động lưu nháp/)).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "Khôi phục nháp" })).toBeVisible();
    await page.getByRole("button", { name: "Khôi phục nháp" }).click();

    await expect(page.getByLabel("Tiêu đề thiết bị")).toHaveValue(draftTitle);
    await expect(page.getByLabel(/Mô tả chi tiết/)).toHaveValue(draftDesc);
    await expect(page.getByLabel("Giá thuê / ngày (VND)")).toHaveValue("310000");

    await page.getByRole("button", { name: "Hủy", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Nháp chưa được lưu. Rời khỏi trang?")).toBeVisible();

    await dialog.getByRole("button", { name: "Ở lại", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/items\/new/);
    await expect(page.getByLabel("Tiêu đề thiết bị")).toHaveValue(draftTitle);

    await page.getByRole("button", { name: "Hủy", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Rời khỏi trang", exact: true }).click();
    await expect(page).toHaveURL(/\/my-items/);
  } finally {
    await page.evaluate(() => {
      window.localStorage.removeItem("gearloop:draft:item:create:v1");
    });
  }
});

test("uploads real item photo with preview, removal, and no URL input (#436)", async ({
  page,
}) => {
  await signIn(page, "mai@gearloop.local");
  await page.goto("/items/new");

  await expect(page.getByLabel(/URL ảnh/)).toHaveCount(0);
  await expect(page.getByText(/\/api\/uploads/)).toHaveCount(0);

  const fileInput = page.getByLabel(/Tải ảnh thiết bị/);

  // Reject unsupported file type inline without adding preview.
  await fileInput.setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not an image"),
  });
  await expect(
    page.getByText("Chỉ hỗ trợ ảnh định dạng JPG hoặc PNG."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Xóa ảnh 1" })).toHaveCount(0);

  // Upload valid PNG and verify preview + public GET route.
  await uploadTestItemPhoto(page);
  const preview = page.getByRole("img", { name: "Ảnh chính của thiết bị" });
  await expect(preview).toBeVisible();
  const photoSrc = await preview.getAttribute("src");
  expect(photoSrc).toMatch(/^\/api\/item-photos\/[0-9a-f-]+\.png$/);
  const imageResponse = await page.request.get(photoSrc!);
  expect(imageResponse.status()).toBe(200);

  // Remove preview cleanly.
  await page.getByRole("button", { name: "Xóa ảnh 1" }).click();
  await expect(preview).toHaveCount(0);
});
