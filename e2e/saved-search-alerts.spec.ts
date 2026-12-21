import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { formatDay } from "../src/lib/format";
import { matchSavedSearchAlertsForItem } from "../src/server/services/saved-search-alert.service";

async function signIn(page: Page, email: string, password = "demo123") {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

function addDaysUtc(baseDate: string, days: number): string {
  const date = new Date(`${baseDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test("US-014 (E4-F8-T3): full saved search alert journey, privacy, dedup, unsubscribe, RBAC & no date hold", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const prisma = new PrismaClient();
  const token = randomUUID().slice(0, 8);
  const keyword = `E2E-Alert-${token}`;
  const todayUtc = new Date().toISOString().slice(0, 10);
  const fromDate = addDaysUtc(todayUtc, 14);
  const midDate = addDaysUtc(todayUtc, 15);
  const toDate = addDaysUtc(todayUtc, 16);

  const createdAlertIds: number[] = [];
  const createdNotificationIds: number[] = [];
  const createdItemIds: number[] = [];

  try {
    const [renterA, owner, category, pickupPoint] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: "an@gearloop.local" } }),
      prisma.user.findUniqueOrThrow({ where: { email: "mai@gearloop.local" } }),
      prisma.category.findFirstOrThrow({ orderBy: { id: "asc" } }),
      prisma.pickupPoint.findFirstOrThrow({ where: { status: "ACTIVE" }, orderBy: { id: "asc" } }),
    ]);

    // 1. OWNER cannot see Save alert UI and is blocked by API (AC-014-05)
    const ownerContext = await browser.newContext({ baseURL });
    const ownerPage = await ownerContext.newPage();
    await signIn(ownerPage, "mai@gearloop.local");
    await ownerPage.goto(`/items?q=${encodeURIComponent(keyword)}&from=${fromDate}&to=${toDate}`);
    await expect(
      ownerPage.getByRole("button", { name: "Theo dõi tìm kiếm này" }),
    ).toHaveCount(0);
    const ownerApiRes = await ownerPage.request.post("/api/saved-search-alerts", {
      data: { query: keyword, fromDate, toDate, consentAccepted: true },
    });
    expect(ownerApiRes.status()).toBe(403);
    expect((await ownerApiRes.json()).code).toBe("ERR-USR-008");
    await ownerPage.goto("/notifications#saved-alerts");
    await expect(ownerPage.getByRole("heading", { name: "Trung tâm thông báo" })).toBeVisible();
    await expect(ownerPage.getByRole("tab", { name: "Tìm kiếm đang theo dõi" })).toHaveCount(0);
    await ownerContext.close();

    // 2. RENTER A searches (0 results) -> no auto-save (E-R6)
    await signIn(page, "an@gearloop.local");
    await page.goto(
      `/items?q=${encodeURIComponent(keyword)}&categoryId=${category.id}&from=${fromDate}&to=${toDate}`,
    );
    await expect(page.getByText("Chưa có tin nào phù hợp")).toBeVisible();
    expect(
      await prisma.savedSearchAlert.count({ where: { renterId: renterA.id, query: keyword } }),
    ).toBe(0);

    // Verify displayed filter values before saving
    await expect(
      page.getByRole("definition").filter({ hasText: `“${keyword}”` }),
    ).toBeVisible();
    await expect(page.getByLabel("Ngày nhận", { exact: true })).toHaveValue(formatDay(fromDate));
    await expect(page.getByLabel("Ngày trả", { exact: true })).toHaveValue(formatDay(toDate));
    await expect(page.getByText(/ngày cảnh báo/i)).toHaveCount(0);

    // 3. AC-014-02: Clicking Save alert without consent fails with ERR-USR-005 and saves 0 rows
    await page.getByRole("button", { name: "Theo dõi tìm kiếm này" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Xác nhận đồng ý lưu tiêu chí tìm kiếm" }),
    ).toBeVisible();
    expect(
      await prisma.savedSearchAlert.count({ where: { renterId: renterA.id, query: keyword } }),
    ).toBe(0);

    // 4. AC-014-01: Check consent and save alert
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Theo dõi tìm kiếm này" }).click();
    const savedNotice = page.getByRole("status").filter({
      hasText: "Đã lưu theo dõi tìm kiếm cho ngày thuê",
    });
    await expect(savedNotice).toBeVisible();
    await expect(savedNotice).not.toContainText(/#\d+/);
    await expect(savedNotice.getByRole("link", { name: "Quản lý theo dõi tìm kiếm" })).toHaveAttribute(
      "href",
      "/notifications#saved-alerts",
    );

    const savedAlert = await prisma.savedSearchAlert.findFirstOrThrow({
      where: { renterId: renterA.id, query: keyword },
    });
    createdAlertIds.push(savedAlert.id);
    expect(savedAlert.consentAcceptedAt).not.toBeNull();

    // 5. AC-014-05: RENTER B cannot view or delete RENTER A's alert
    const renterBContext = await browser.newContext({ baseURL });
    const renterBPage = await renterBContext.newPage();
    await signIn(renterBPage, "linh@gearloop.local");
    await renterBPage.goto("/notifications");
    await renterBPage.getByRole("tab", { name: "Tìm kiếm đang theo dõi" }).click();
    await expect(renterBPage.getByRole("tabpanel", { name: "Tìm kiếm đang theo dõi" })).toBeVisible();
    await expect(renterBPage.getByText(keyword)).toHaveCount(0);
    const forbiddenDel = await renterBPage.request.delete(
      `/api/saved-search-alerts/${savedAlert.id}`,
    );
    expect(forbiddenDel.status()).toBe(403);
    const forbiddenBody = await forbiddenDel.json();
    expect(forbiddenBody.code).toBe("ERR-USR-008");
    expect(JSON.stringify(forbiddenBody)).not.toContain(keyword);
    await renterBContext.close();

    // 6. AC-014-03: Ineligible items produce 0 NTF-014
    const makeItem = async (
      titleSuffix: string,
      status: "ACTIVE" | "ARCHIVED",
      days: Array<{ date: string; kind: "FREE" | "BLOCKED" }>,
    ) => {
      const item = await prisma.item.create({
        data: {
          ownerId: owner.id,
          categoryId: category.id,
          title: `${keyword} ${titleSuffix}`,
          description: "Thiết bị kiểm thử E2E",
          condition: "Mới 99%",
          replacementValueVnd: 10_000_000,
          status,
          rateTiers: { create: { minDays: 1, maxDays: null, pricePerDayVnd: 300_000 } },
          depositPolicy: { create: { percent: 30 } },
          pickupPoints: { create: { pickupPointId: pickupPoint.id } },
          calendarDays: {
            create: days.map((d) => ({
              date: new Date(`${d.date}T00:00:00.000Z`),
              kind: d.kind,
            })),
          },
        },
      });
      createdItemIds.push(item.id);
      return item;
    };

    const hiddenItem = await makeItem("Hidden", "ARCHIVED", [
      { date: fromDate, kind: "FREE" },
      { date: midDate, kind: "FREE" },
      { date: toDate, kind: "FREE" },
    ]);
    const missingDayItem = await makeItem("MissingDay", "ACTIVE", [
      { date: fromDate, kind: "FREE" },
      { date: toDate, kind: "FREE" },
    ]);
    const blockedDayItem = await makeItem("BlockedDay", "ACTIVE", [
      { date: fromDate, kind: "FREE" },
      { date: midDate, kind: "BLOCKED" },
      { date: toDate, kind: "FREE" },
    ]);

    for (const bad of [hiddenItem, missingDayItem, blockedDayItem]) {
      const res = await matchSavedSearchAlertsForItem(bad.id, { db: prisma, todayUtc });
      expect(res.deliveredCount).toBe(0);
    }

    // 7. AC-014-03: Eligible ACTIVE item with all FREE days sends exactly 1 NTF-014 even on retry
    const matchingItem = await makeItem("Matching", "ACTIVE", [
      { date: fromDate, kind: "FREE" },
      { date: midDate, kind: "FREE" },
      { date: toDate, kind: "FREE" },
    ]);
    const firstMatch = await matchSavedSearchAlertsForItem(matchingItem.id, { db: prisma, todayUtc });
    expect(firstMatch.deliveredCount).toBe(1);
    createdNotificationIds.push(...firstMatch.notificationIds);

    const retryMatch = await matchSavedSearchAlertsForItem(matchingItem.id, { db: prisma, todayUtc });
    expect(retryMatch.deliveredCount).toBe(0);
    expect(retryMatch.skippedDuplicateCount).toBe(1);

    // Check UI notifications shows exactly 1 NTF-014 for this item and links to /items/:id
    await page.goto("/notifications");
    const inboxTab = page.getByRole("tab", { name: "Thông báo" });
    const searchesTab = page.getByRole("tab", { name: "Tìm kiếm đang theo dõi" });
    await expect(inboxTab).toHaveAttribute("aria-selected", "true");
    const notification = page.getByRole("option", { name: matchingItem.title });
    await expect(notification).toHaveCount(1);
    await notification.click();
    await expect(page.getByRole("link", { name: "Xem thiết bị", exact: true })).toHaveAttribute(
      "href",
      `/items/${matchingItem.id}`,
    );

    // 8. AC-014-04: Unsubscribe removes alert and stops future notifications
    await inboxTab.press("ArrowRight");
    await expect(searchesTab).toBeFocused();
    await expect(searchesTab).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/#saved-alerts$/);
    const alertRow = page.getByTestId(`saved-alert-${savedAlert.id}`);
    await expect(alertRow).toBeVisible();
    const unsubscribe = alertRow.getByRole("button", { name: "Hủy theo dõi" });
    const confirm = alertRow.getByRole("button", { name: "Xác nhận hủy" });
    await unsubscribe.click();
    await expect(confirm).toBeVisible();
    await alertRow.getByRole("button", { name: "Giữ lại" }).click();
    await expect(confirm).toHaveCount(0);
    expect(await prisma.savedSearchAlert.count({ where: { id: savedAlert.id } })).toBe(1);
    await unsubscribe.click();
    await confirm.click();
    await expect(
      page.getByRole("status").filter({ hasText: "Đã hủy theo dõi tìm kiếm" }),
    ).toBeVisible();
    await expect(alertRow).toHaveCount(0);
    await searchesTab.press("ArrowLeft");
    await expect(inboxTab).toBeFocused();
    await expect(inboxTab).toHaveAttribute("aria-selected", "true");
    await expect(page).not.toHaveURL(/#saved-alerts$/);
    await searchesTab.click();
    await expect(searchesTab).toHaveAttribute("aria-selected", "true");
    await expect(alertRow).toHaveCount(0);

    const afterUnsubItem = await makeItem("AfterUnsub", "ACTIVE", [
      { date: fromDate, kind: "FREE" },
      { date: midDate, kind: "FREE" },
      { date: toDate, kind: "FREE" },
    ]);
    const afterUnsubMatch = await matchSavedSearchAlertsForItem(afterUnsubItem.id, {
      db: prisma,
      todayUtc,
    });
    expect(afterUnsubMatch.deliveredCount).toBe(0);

    // 9. AC-014-06 (E-R1): Alert did not hold days -> Renter B books first, Renter A gets 409 ERR-USR-001
    const renterBContext2 = await browser.newContext({ baseURL });
    const renterBPage2 = await renterBContext2.newPage();
    await signIn(renterBPage2, "linh@gearloop.local");
    const bookBRes = await renterBPage2.request.post("/api/bookings", {
      data: {
        itemId: matchingItem.id,
        startDate: fromDate,
        endDate: toDate,
        pickupPointId: pickupPoint.id,
      },
    });
    expect(bookBRes.status()).toBe(200);
    await renterBContext2.close();

    const bookARes = await page.request.post("/api/bookings", {
      data: {
        itemId: matchingItem.id,
        startDate: fromDate,
        endDate: toDate,
        pickupPointId: pickupPoint.id,
      },
    });
    expect(bookARes.status()).toBe(409);
    expect((await bookARes.json()).code).toBe("ERR-USR-001");
  } finally {
    if (createdAlertIds.length > 0) {
      await prisma.savedSearchAlertDelivery.deleteMany({
        where: { alertId: { in: createdAlertIds } },
      });
      await prisma.savedSearchAlert.deleteMany({
        where: { id: { in: createdAlertIds } },
      });
    }
    if (createdNotificationIds.length > 0) {
      await prisma.notification.deleteMany({
        where: { id: { in: createdNotificationIds } },
      });
    }
    await prisma.$disconnect();
  }
});
