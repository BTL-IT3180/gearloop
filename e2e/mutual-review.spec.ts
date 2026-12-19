import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient, type LedgerEntryType } from "@prisma/client";
import { requireTestDatabaseUrl } from "../tests/helpers/test-database";

type AggregateSnapshot = {
  dbCount: number;
  dbSum: number;
  apiAverage: number | null;
  apiCount: number;
};

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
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

function roundOneDecimal(sum: number, count: number): number {
  return Math.round((sum / count) * 10) / 10;
}

async function readAggregateSnapshot(
  db: PrismaClient,
  adminPage: Page,
  targetUserId: number,
): Promise<AggregateSnapshot> {
  const agg = await db.review.aggregate({
    where: { targetId: targetUserId },
    _count: { _all: true },
    _sum: { rating: true },
  });
  const response = await adminPage.request.get(
    `/api/users/${targetUserId}/review-summary`,
  );
  const body = (await response.json()) as {
    data: {
      targetUserId: number;
      averageRating: number | null;
      reviewCount: number;
    };
  };
  expect(response.status(), JSON.stringify(body)).toBe(200);
  expect(Object.keys(body.data).sort()).toEqual([
    "averageRating",
    "reviewCount",
    "targetUserId",
  ]);
  return {
    dbCount: agg._count._all,
    dbSum: agg._sum.rating ?? 0,
    apiAverage: body.data.averageRating,
    apiCount: body.data.reviewCount,
  };
}

/**
 * Tạo Booking fixture tuân thủ trigger `Booking_check_links` của PostgreSQL:
 * - `returnedAt` do DB tự gán khi INSERT/UPDATE sang `RETURNED` và là bất biến.
 * - Với các trạng thái sau trả đồ (`CLOSED`, `RESOLVED`, `DISPUTED`), tạo ở `RETURNED`
 *   để trigger tự điền `returnedAt`, sau đó cập nhật sang trạng thái đích.
 */
async function seedBookingInStatus(
  db: PrismaClient,
  params: {
    itemId: number;
    renterId: number;
    startDate: string;
    endDate: string;
    status: "CLOSED" | "RESOLVED" | "DISPUTED" | "CANCELLED";
    totalVnd: number;
    depositVnd: number;
  },
): Promise<{ id: number }> {
  if (params.status === "CANCELLED") {
    return db.booking.create({
      data: {
        itemId: params.itemId,
        renterId: params.renterId,
        startDate: new Date(`${params.startDate}T00:00:00.000Z`),
        endDate: new Date(`${params.endDate}T00:00:00.000Z`),
        status: "CANCELLED",
        totalVnd: params.totalVnd,
        depositVnd: params.depositVnd,
      },
      select: { id: true },
    });
  }

  const returnedBooking = await db.booking.create({
    data: {
      itemId: params.itemId,
      renterId: params.renterId,
      startDate: new Date(`${params.startDate}T00:00:00.000Z`),
      endDate: new Date(`${params.endDate}T00:00:00.000Z`),
      status: "RETURNED",
      totalVnd: params.totalVnd,
      depositVnd: params.depositVnd,
    },
    select: { id: true },
  });

  return db.booking.update({
    where: { id: returnedBooking.id },
    data: { status: params.status },
    select: { id: true },
  });
}

/**
 * Ghi từng dòng `DepositLedger` tuần tự để trigger `DepositLedger_check_entry`
 * luôn thấy khoản `DEPOSIT_HELD` trước khi kiểm tra số dư cho `DEDUCT`/`RELEASE`.
 */
async function appendLedgerEntriesSequentially(
  db: PrismaClient,
  entries: readonly {
    bookingId: number;
    type: LedgerEntryType;
    amountVnd: number;
    eventKey: string;
    reason: string;
    createdById: number | null;
  }[],
): Promise<void> {
  for (const entry of entries) {
    await db.depositLedger.create({ data: entry });
  }
}

test("US-015 (#313): mutual review flow for CLOSED and RESOLVED settled bookings updates anonymous profile summaries", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const db = new PrismaClient({
    datasourceUrl: requireTestDatabaseUrl().toString(),
  });
  const renterCtx = await browser.newContext({ baseURL });
  const ownerCtx = await browser.newContext({ baseURL });
  const adminCtx = await browser.newContext({ baseURL });
  const renter = await renterCtx.newPage();
  const owner = await ownerCtx.newPage();
  const admin = await adminCtx.newPage();

  const runKey = randomUUID().slice(0, 8);
  const depositVnd = 2_000_000;

  try {
    const [mai, an, adminUser] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { email: "mai@gearloop.local" } }),
      db.user.findUniqueOrThrow({ where: { email: "an@gearloop.local" } }),
      db.user.findUniqueOrThrow({ where: { email: "admin@gearloop.local" } }),
    ]);
    const item = await db.item.findFirstOrThrow({
      where: { ownerId: mai.id, status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: { id: true, title: true },
    });

    await Promise.all([
      signIn(renter, "an@gearloop.local"),
      signIn(owner, "mai@gearloop.local"),
      signIn(admin, "admin@gearloop.local"),
    ]);

    const ownerBefore = await readAggregateSnapshot(db, admin, mai.id);
    const renterBefore = await readAggregateSnapshot(db, admin, an.id);

    // 1. Tạo lượt thuê CLOSED đã quyết toán cọc (số dư = 0)
    const closedBooking = await seedBookingInStatus(db, {
      itemId: item.id,
      renterId: an.id,
      startDate: "2031-02-01",
      endDate: "2031-02-02",
      status: "CLOSED",
      totalVnd: 500_000,
      depositVnd,
    });
    await appendLedgerEntriesSequentially(db, [
      {
        bookingId: closedBooking.id,
        type: "DEPOSIT_HELD",
        amountVnd: depositVnd,
        eventKey: `e2e-review-closed-hold-${runKey}`,
        reason: "Tạm giữ cọc lượt thuê CLOSED",
        createdById: an.id,
      },
      {
        bookingId: closedBooking.id,
        type: "RELEASE",
        amountVnd: depositVnd,
        eventKey: `e2e-review-closed-release-${runKey}`,
        reason: "Hoàn cọc sau khi đóng lượt thuê CLOSED",
        createdById: null,
      },
    ]);

    // 2. Tạo lượt thuê RESOLVED đã phân xử và quyết toán cọc (số dư = 0)
    const resolvedBooking = await seedBookingInStatus(db, {
      itemId: item.id,
      renterId: an.id,
      startDate: "2031-03-01",
      endDate: "2031-03-02",
      status: "RESOLVED",
      totalVnd: 500_000,
      depositVnd,
    });
    await db.damageClaim.create({
      data: {
        bookingId: resolvedBooking.id,
        openedById: mai.id,
        status: "RESOLVED",
        reason: "Trầy xước nhẹ vỏ máy (E2E review)",
        amountRequestedVnd: 500_000,
        amountAwardedVnd: 500_000,
        resolvedById: adminUser.id,
        resolvedAt: new Date("2031-03-03T10:00:00.000Z"),
      },
    });
    await appendLedgerEntriesSequentially(db, [
      {
        bookingId: resolvedBooking.id,
        type: "DEPOSIT_HELD",
        amountVnd: depositVnd,
        eventKey: `e2e-review-resolved-hold-${runKey}`,
        reason: "Tạm giữ cọc lượt thuê RESOLVED",
        createdById: an.id,
      },
      {
        bookingId: resolvedBooking.id,
        type: "DEDUCT",
        amountVnd: 500_000,
        eventKey: `e2e-review-resolved-settle-${runKey}`,
        reason: "Khấu trừ theo quyết định phân xử",
        createdById: adminUser.id,
      },
      {
        bookingId: resolvedBooking.id,
        type: "RELEASE",
        amountVnd: 1_500_000,
        eventKey: `e2e-review-resolved-settle-${runKey}`,
        reason: "Hoàn phần cọc còn lại sau phân xử",
        createdById: adminUser.id,
      },
    ]);

    // 3. Lượt CLOSED: Renter chấm Owner (5 sao) qua UI
    await renter.goto("/bookings");
    await renter
      .locator(`#booking-${closedBooking.id}`)
      .getByRole("link", { name: "Đánh giá lượt thuê", exact: true })
      .click();
    await expect(renter).toHaveURL(
      new RegExp(`/bookings/${closedBooking.id}/handover`),
    );

    const renterClosedForm = renter.getByRole("form", {
      name: `Biểu mẫu đánh giá lượt thuê #${closedBooking.id}`,
    });
    // Kiểm tra chặn phía client khi chưa chọn số sao
    await renterClosedForm
      .getByRole("button", { name: "Gửi đánh giá", exact: true })
      .click();
    await expect(renterClosedForm.getByRole("alert")).toContainText(
      "số nguyên từ 1 đến 5",
    );

    const secretRenterComment = `E2E-SECRET-RENTER-CLOSED-${runKey}`;
    await renterClosedForm
      .getByRole("radio", { name: "5 sao ★", exact: true })
      .check();
    await renterClosedForm
      .getByLabel(/Nhận xét/)
      .fill(secretRenterComment);
    await renterClosedForm
      .getByRole("button", { name: "Gửi đánh giá", exact: true })
      .click();

    await expect(
      renter.getByText("Bạn đã gửi đánh giá cho lượt thuê này."),
    ).toBeVisible();
    await expect(
      renter.getByRole("button", { name: "Gửi đánh giá", exact: true }),
    ).toHaveCount(0);

    // Tải lại trang vẫn khóa gửi trùng
    await renter.reload();
    await expect(
      renter.getByText("Bạn đã gửi đánh giá cho lượt thuê này."),
    ).toBeVisible();
    await expect(
      renter.getByRole("button", { name: "Gửi đánh giá", exact: true }),
    ).toHaveCount(0);

    // Kiểm tra tổng hợp trên hồ sơ Owner và xác minh không lộ danh tính/nhận xét/mã đơn
    const expectedOwnerCount1 = ownerBefore.dbCount + 1;
    const expectedOwnerAvg1 = roundOneDecimal(
      ownerBefore.dbSum + 5,
      expectedOwnerCount1,
    );
    await renter.goto(`/users/${mai.id}`);
    await expect(
      renter.getByRole("heading", {
        name: `Hồ sơ người dùng — ${mai.fullName}`,
        level: 1,
      }),
    ).toBeVisible();
    await expect(renter.getByTestId("review-summary-average")).toContainText(
      `★ ${expectedOwnerAvg1.toFixed(1)} / 5`,
    );
    await expect(renter.getByTestId("review-summary-count")).toContainText(
      `Dựa trên ${expectedOwnerCount1} lượt đánh giá đã quyết toán`,
    );
    const ownerProfileText = await renter.locator("main").innerText();
    expect(ownerProfileText).not.toContain(an.fullName);
    expect(ownerProfileText).not.toContain(secretRenterComment);
    expect(ownerProfileText).not.toContain(`#${closedBooking.id}`);

    // 4. Lượt CLOSED: Owner chấm Renter (4 sao) trên viewport mobile (390x844)
    await owner.setViewportSize({ width: 390, height: 844 });
    await owner.goto("/requests");
    await owner
      .locator(`#booking-${closedBooking.id}`)
      .getByRole("link", { name: "Đánh giá lượt thuê", exact: true })
      .click();
    await expect(owner).toHaveURL(
      new RegExp(`/bookings/${closedBooking.id}/handover`),
    );
    await expectNoHorizontalOverflow(owner);

    const secretOwnerComment = `E2E-SECRET-OWNER-CLOSED-${runKey}`;
    const ownerClosedForm = owner.getByRole("form", {
      name: `Biểu mẫu đánh giá lượt thuê #${closedBooking.id}`,
    });
    await ownerClosedForm
      .getByRole("radio", { name: "4 sao ★", exact: true })
      .check();
    await ownerClosedForm.getByLabel(/Nhận xét/).fill(secretOwnerComment);
    await ownerClosedForm
      .getByRole("button", { name: "Gửi đánh giá", exact: true })
      .click();

    await expect(
      owner.getByText("Bạn đã gửi đánh giá cho lượt thuê này."),
    ).toBeVisible();
    await expect(
      owner.getByRole("button", { name: "Gửi đánh giá", exact: true }),
    ).toHaveCount(0);

    const expectedRenterCount1 = renterBefore.dbCount + 1;
    const expectedRenterAvg1 = roundOneDecimal(
      renterBefore.dbSum + 4,
      expectedRenterCount1,
    );
    await owner
      .getByRole("link", {
        name: new RegExp(`Xem điểm tổng hợp trên hồ sơ của ${an.fullName}`),
      })
      .click();
    await expect(owner).toHaveURL(`/users/${an.id}`);
    await expectNoHorizontalOverflow(owner);
    await expect(owner.getByTestId("review-summary-average")).toContainText(
      `★ ${expectedRenterAvg1.toFixed(1)} / 5`,
    );
    await expect(owner.getByTestId("review-summary-count")).toContainText(
      `Dựa trên ${expectedRenterCount1} lượt đánh giá đã quyết toán`,
    );
    const renterProfileText = await owner.locator("main").innerText();
    expect(renterProfileText).not.toContain(mai.fullName);
    expect(renterProfileText).not.toContain(secretOwnerComment);
    expect(renterProfileText).not.toContain(`#${closedBooking.id}`);

    // 5. Lượt RESOLVED đã quyết toán: Renter chấm Owner (3 sao) và Owner chấm Renter (5 sao)
    await renter.goto(`/bookings/${resolvedBooking.id}/handover`);
    const renterResolvedForm = renter.getByRole("form", {
      name: `Biểu mẫu đánh giá lượt thuê #${resolvedBooking.id}`,
    });
    await renterResolvedForm
      .getByRole("radio", { name: "3 sao ★", exact: true })
      .check();
    await renterResolvedForm
      .getByRole("button", { name: "Gửi đánh giá", exact: true })
      .click();
    await expect(
      renter.getByText("Bạn đã gửi đánh giá cho lượt thuê này."),
    ).toBeVisible();

    await owner.setViewportSize({ width: 1440, height: 900 });
    await owner.goto(`/bookings/${resolvedBooking.id}/handover`);
    const ownerResolvedForm = owner.getByRole("form", {
      name: `Biểu mẫu đánh giá lượt thuê #${resolvedBooking.id}`,
    });
    await ownerResolvedForm
      .getByRole("radio", { name: "5 sao ★", exact: true })
      .check();
    await ownerResolvedForm
      .getByRole("button", { name: "Gửi đánh giá", exact: true })
      .click();
    await expect(
      owner.getByText("Bạn đã gửi đánh giá cho lượt thuê này."),
    ).toBeVisible();

    // Xác minh điểm tổng hợp cuối cùng của cả 2 bên qua API + trang chi tiết thiết bị
    const expectedOwnerCount2 = ownerBefore.dbCount + 2;
    const expectedOwnerAvg2 = roundOneDecimal(
      ownerBefore.dbSum + 5 + 3,
      expectedOwnerCount2,
    );
    const expectedRenterCount2 = renterBefore.dbCount + 2;
    const expectedRenterAvg2 = roundOneDecimal(
      renterBefore.dbSum + 4 + 5,
      expectedRenterCount2,
    );

    const ownerAfter = await readAggregateSnapshot(db, admin, mai.id);
    const renterAfter = await readAggregateSnapshot(db, admin, an.id);
    expect(ownerAfter).toEqual({
      dbCount: expectedOwnerCount2,
      dbSum: ownerBefore.dbSum + 8,
      apiAverage: expectedOwnerAvg2,
      apiCount: expectedOwnerCount2,
    });
    expect(renterAfter).toEqual({
      dbCount: expectedRenterCount2,
      dbSum: renterBefore.dbSum + 9,
      apiAverage: expectedRenterAvg2,
      apiCount: expectedRenterCount2,
    });

    await renter.goto(`/items/${item.id}`);
    await expect(
      renter.getByText(
        `★ ${expectedOwnerAvg2.toFixed(1)} / 5 · ${expectedOwnerCount2} lượt đánh giá`,
      ),
    ).toBeVisible();
  } finally {
    await Promise.all([
      renterCtx.close(),
      ownerCtx.close(),
      adminCtx.close(),
      db.$disconnect(),
    ]);
  }
});

test("US-015 (#313): rejects all forbidden/invalid review actions via UI and API without altering rating aggregates", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const db = new PrismaClient({
    datasourceUrl: requireTestDatabaseUrl().toString(),
  });
  const renterCtx = await browser.newContext({ baseURL });
  const ownerCtx = await browser.newContext({ baseURL });
  const outsiderCtx = await browser.newContext({ baseURL });
  const adminCtx = await browser.newContext({ baseURL });
  const guestCtx = await browser.newContext({ baseURL });

  const renter = await renterCtx.newPage();
  const owner = await ownerCtx.newPage();
  const outsider = await outsiderCtx.newPage();
  const admin = await adminCtx.newPage();
  const guest = await guestCtx.newPage();

  const runKey = randomUUID().slice(0, 8);
  const depositVnd = 1_500_000;

  try {
    const [mai, an, linh] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { email: "mai@gearloop.local" } }),
      db.user.findUniqueOrThrow({ where: { email: "an@gearloop.local" } }),
      db.user.findUniqueOrThrow({ where: { email: "linh@gearloop.local" } }),
    ]);
    const item = await db.item.findFirstOrThrow({
      where: { ownerId: mai.id, status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: { id: true },
    });

    await Promise.all([
      signIn(renter, "an@gearloop.local"),
      signIn(owner, "mai@gearloop.local"),
      signIn(outsider, "linh@gearloop.local"),
      signIn(admin, "admin@gearloop.local"),
    ]);

    // 1. Booking CLOSED đã quyết toán (Renter chấm 1 lần hợp lệ để test gửi trùng + payload sai phía Owner)
    const settledBooking = await seedBookingInStatus(db, {
      itemId: item.id,
      renterId: an.id,
      startDate: "2031-04-01",
      endDate: "2031-04-02",
      status: "CLOSED",
      totalVnd: 400_000,
      depositVnd,
    });
    await appendLedgerEntriesSequentially(db, [
      {
        bookingId: settledBooking.id,
        type: "DEPOSIT_HELD",
        amountVnd: depositVnd,
        eventKey: `e2e-rev-neg-settled-hold-${runKey}`,
        reason: "Tạm giữ cọc",
        createdById: an.id,
      },
      {
        bookingId: settledBooking.id,
        type: "RELEASE",
        amountVnd: depositVnd,
        eventKey: `e2e-rev-neg-settled-rel-${runKey}`,
        reason: "Hoàn cọc",
        createdById: null,
      },
    ]);
    const initialReviewRes = await renter.request.post(
      `/api/bookings/${settledBooking.id}/reviews`,
      { data: { rating: 5, comment: "Đánh giá ban đầu hợp lệ" } },
    );
    expect(initialReviewRes.status()).toBe(201);

    // 2. Booking CANCELLED
    const cancelledBooking = await seedBookingInStatus(db, {
      itemId: item.id,
      renterId: an.id,
      startDate: "2031-05-01",
      endDate: "2031-05-02",
      status: "CANCELLED",
      totalVnd: 400_000,
      depositVnd,
    });
    await appendLedgerEntriesSequentially(db, [
      {
        bookingId: cancelledBooking.id,
        type: "DEPOSIT_HELD",
        amountVnd: depositVnd,
        eventKey: `e2e-rev-neg-cancel-hold-${runKey}`,
        reason: "Tạm giữ cọc",
        createdById: an.id,
      },
      {
        bookingId: cancelledBooking.id,
        type: "RELEASE",
        amountVnd: depositVnd,
        eventKey: `e2e-rev-neg-cancel-rel-${runKey}`,
        reason: "Hoàn cọc do hủy đơn",
        createdById: an.id,
      },
    ]);

    // 3. Booking DISPUTED với khiếu nại OPEN (chưa giải quyết & cọc chưa quyết toán)
    const disputedBooking = await seedBookingInStatus(db, {
      itemId: item.id,
      renterId: an.id,
      startDate: "2031-06-01",
      endDate: "2031-06-02",
      status: "DISPUTED",
      totalVnd: 400_000,
      depositVnd,
    });
    await db.damageClaim.create({
      data: {
        bookingId: disputedBooking.id,
        openedById: mai.id,
        status: "OPEN",
        reason: "Khiếu nại đang mở chưa phân xử",
        amountRequestedVnd: 300_000,
      },
    });
    await appendLedgerEntriesSequentially(db, [
      {
        bookingId: disputedBooking.id,
        type: "DEPOSIT_HELD",
        amountVnd: depositVnd,
        eventKey: `e2e-rev-neg-dispute-hold-${runKey}`,
        reason: "Tạm giữ cọc đang tranh chấp",
        createdById: an.id,
      },
    ]);

    async function assertAggregatesUnchanged(
      label: string,
      action: () => Promise<void>,
    ) {
      const [ownerBefore, renterBefore] = await Promise.all([
        readAggregateSnapshot(db, admin, mai.id),
        readAggregateSnapshot(db, admin, an.id),
      ]);
      await action();
      const [ownerAfter, renterAfter] = await Promise.all([
        readAggregateSnapshot(db, admin, mai.id),
        readAggregateSnapshot(db, admin, an.id),
      ]);
      expect(ownerAfter, `Owner aggregate changed after: ${label}`).toEqual(
        ownerBefore,
      );
      expect(renterAfter, `Renter aggregate changed after: ${label}`).toEqual(
        renterBefore,
      );
    }

    // Case A: Người ngoài lượt thuê (UI + API) -> không lộ thông tin lượt thuê, 403 ERR-USR-008
    await assertAggregatesUnchanged("outsider review attempt", async () => {
      await outsider.goto(`/bookings/${settledBooking.id}/handover`);
      await expect(outsider.locator("main").getByRole("alert")).toContainText(
        "Bạn không có quyền thực hiện thao tác này.",
      );
      await expect(
        outsider.getByRole("button", { name: "Gửi đánh giá", exact: true }),
      ).toHaveCount(0);

      const statusRes = await outsider.request.get(
        `/api/bookings/${settledBooking.id}/review-status`,
      );
      expect(statusRes.status()).toBe(403);
      expect(await statusRes.json()).toMatchObject({ code: "ERR-USR-008" });

      const postRes = await outsider.request.post(
        `/api/bookings/${settledBooking.id}/reviews`,
        { data: { rating: 1 } },
      );
      expect(postRes.status()).toBe(403);
      expect(await postRes.json()).toMatchObject({ code: "ERR-USR-008" });
    });

    // Case B: Gửi trùng lượt đánh giá (UI + API) -> 409 ERR-USR-027
    await assertAggregatesUnchanged("duplicate review submission", async () => {
      await renter.goto(`/bookings/${settledBooking.id}/handover`);
      await expect(
        renter.getByText("Bạn đã gửi đánh giá cho lượt thuê này."),
      ).toBeVisible();
      await expect(
        renter.getByRole("button", { name: "Gửi đánh giá", exact: true }),
      ).toHaveCount(0);

      const dupRes = await renter.request.post(
        `/api/bookings/${settledBooking.id}/reviews`,
        { data: { rating: 1, comment: "Cố tình gửi lại" } },
      );
      expect(dupRes.status()).toBe(409);
      expect(await dupRes.json()).toMatchObject({ code: "ERR-USR-027" });
    });

    // Case C: Điểm sai kiểu (chuỗi, số thập phân), ngoài khoảng (0, 6) và trường giả mạo targetId/authorId -> 400 ERR-USR-005
    const invalidPayloads: readonly { label: string; payload: unknown }[] = [
      { label: "rating string '5'", payload: { rating: "5" } },
      { label: "rating decimal 4.5", payload: { rating: 4.5 } },
      { label: "rating out of range 0", payload: { rating: 0 } },
      { label: "rating out of range 6", payload: { rating: 6 } },
      {
        label: "spoofed targetId",
        payload: { rating: 5, targetId: linh.id },
      },
      {
        label: "spoofed authorId",
        payload: { rating: 5, authorId: linh.id },
      },
    ];
    for (const itemCase of invalidPayloads) {
      await assertAggregatesUnchanged(itemCase.label, async () => {
        const res = await owner.request.post(
          `/api/bookings/${settledBooking.id}/reviews`,
          { data: itemCase.payload },
        );
        expect(res.status(), itemCase.label).toBe(400);
        expect(await res.json()).toMatchObject({ code: "ERR-USR-005" });
      });
    }

    // Case D: Lượt thuê đã hủy (CANCELLED) -> UI ẩn form, API trả 409 ERR-USR-026
    await assertAggregatesUnchanged("cancelled booking review", async () => {
      await renter.goto(`/bookings/${cancelledBooking.id}/handover`);
      await expect(
        renter.getByText(
          "Chỉ có thể đánh giá sau khi lượt thuê đã hoàn tất quyết toán.",
        ),
      ).toBeVisible();
      await expect(
        renter.getByRole("button", { name: "Gửi đánh giá", exact: true }),
      ).toHaveCount(0);

      const renterRes = await renter.request.post(
        `/api/bookings/${cancelledBooking.id}/reviews`,
        { data: { rating: 5 } },
      );
      expect(renterRes.status()).toBe(409);
      expect(await renterRes.json()).toMatchObject({ code: "ERR-USR-026" });

      const ownerRes = await owner.request.post(
        `/api/bookings/${cancelledBooking.id}/reviews`,
        { data: { rating: 5 } },
      );
      expect(ownerRes.status()).toBe(409);
      expect(await ownerRes.json()).toMatchObject({ code: "ERR-USR-026" });
    });

    // Case E: Tranh chấp chưa giải quyết (DISPUTED + OPEN claim) -> UI ẩn form, API trả 409 ERR-USR-026
    await assertAggregatesUnchanged("unresolved dispute review", async () => {
      await renter.goto(`/bookings/${disputedBooking.id}/handover`);
      await expect(
        renter.getByText(
          "Chỉ có thể đánh giá sau khi lượt thuê đã hoàn tất quyết toán.",
        ),
      ).toBeVisible();
      await expect(
        renter.getByRole("button", { name: "Gửi đánh giá", exact: true }),
      ).toHaveCount(0);

      const renterRes = await renter.request.post(
        `/api/bookings/${disputedBooking.id}/reviews`,
        { data: { rating: 2 } },
      );
      expect(renterRes.status()).toBe(409);
      expect(await renterRes.json()).toMatchObject({ code: "ERR-USR-026" });

      const ownerRes = await owner.request.post(
        `/api/bookings/${disputedBooking.id}/reviews`,
        { data: { rating: 2 } },
      );
      expect(ownerRes.status()).toBe(409);
      expect(await ownerRes.json()).toMatchObject({ code: "ERR-USR-026" });
    });

    // Case F: ADMIN không được gửi đánh giá (UI không hiện form, API trả 403 ERR-USR-008)
    await assertAggregatesUnchanged("admin review attempt", async () => {
      await admin.goto(`/bookings/${settledBooking.id}/handover`);
      await expect(
        admin.getByRole("button", { name: "Gửi đánh giá", exact: true }),
      ).toHaveCount(0);

      const adminRes = await admin.request.post(
        `/api/bookings/${settledBooking.id}/reviews`,
        { data: { rating: 5 } },
      );
      expect(adminRes.status()).toBe(403);
      expect(await adminRes.json()).toMatchObject({ code: "ERR-USR-008" });
    });

    // Case G: Người không có quyền xem điểm tổng hợp trên hồ sơ (linh xem hồ sơ an + khách chưa đăng nhập)
    await assertAggregatesUnchanged(
      "unauthorized profile summary access",
      async () => {
        await outsider.goto(`/users/${an.id}`);
        await expect(
          outsider.getByRole("heading", { name: "Hồ sơ người dùng", level: 1 }),
        ).toBeVisible();
        await expect(outsider.locator("main").getByRole("alert")).toContainText(
          "Bạn không có quyền thực hiện thao tác này.",
        );
        await expect(outsider.getByTestId("review-summary-box")).toHaveCount(0);

        const outsiderSummaryRes = await outsider.request.get(
          `/api/users/${an.id}/review-summary`,
        );
        expect(outsiderSummaryRes.status()).toBe(403);
        expect(await outsiderSummaryRes.json()).toMatchObject({
          code: "ERR-USR-008",
        });

        const guestSummaryRes = await guest.request.get(
          `/api/users/${mai.id}/review-summary`,
        );
        expect(guestSummaryRes.status()).toBe(401);
        expect(await guestSummaryRes.json()).toMatchObject({
          code: "ERR-SYS-003",
        });
      },
    );
  } finally {
    await Promise.all([
      renterCtx.close(),
      ownerCtx.close(),
      outsiderCtx.close(),
      adminCtx.close(),
      guestCtx.close(),
      db.$disconnect(),
    ]);
  }
});
