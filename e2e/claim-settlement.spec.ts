import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { formatVnd } from "../src/features/items/format";
import { requireTestDatabaseUrl } from "../tests/helpers/test-database";

const MINIMAL_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);

/** Tải ảnh bàn giao thật qua API (#281): biên bản chỉ nhận ảnh do hệ thống lưu. */
async function uploadEvidence(page: Page, bookingId: number, phase: "PICKUP" | "RETURN") {
  const response = await page.request.post("/api/uploads/condition-photos", {
    multipart: {
      file: { name: `${phase.toLowerCase()}-evidence.png`, mimeType: "image/png", buffer: MINIMAL_PNG_BUFFER },
      bookingId: String(bookingId),
      phase,
      capturedAt: new Date().toISOString(),
    },
  });
  const body = await response.json();
  expect(response.status(), JSON.stringify(body)).toBe(200);
  return (body.data as { url: string }).url;
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/");
}

test("opens a claim after return and settles the deposit exactly once", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const db = new PrismaClient({ datasourceUrl: requireTestDatabaseUrl().toString() });
  const renter = await browser.newPage({ baseURL });
  const owner = await browser.newPage({ baseURL });
  const admin = await browser.newPage({ baseURL });

  try {
    const dateFrom = new Date();
    dateFrom.setUTCHours(0, 0, 0, 0);
    dateFrom.setUTCDate(dateFrom.getUTCDate() + 45);
    const available = await db.calendarDay.findFirstOrThrow({
      where: { date: { gte: dateFrom }, kind: "FREE", item: { title: { contains: "Sony A7 III" }, owner: { email: "mai@gearloop.local" } } },
      orderBy: { date: "asc" },
      select: {
        date: true,
        itemId: true,
        item: {
          select: {
            title: true,
            pickupPoints: {
              where: { pickupPoint: { status: "ACTIVE" } },
              take: 1,
              select: { pickupPointId: true },
            },
            category: { select: { checklistItems: { orderBy: { id: "asc" } } } },
          },
        },
      },
    });
    const date = available.date.toISOString().slice(0, 10);
    const checklist = available.item.category.checklistItems;
    const pickupPointId = available.item.pickupPoints[0]?.pickupPointId;
    expect(pickupPointId).toBeDefined();

    await signIn(renter, "an@gearloop.local");
    const created = await renter.request.post("/api/bookings", {
      data: { itemId: available.itemId, startDate: date, endDate: date, pickupPointId },
    });
    const createdBody = await created.json();
    expect(created.status(), JSON.stringify(createdBody)).toBe(200);
    const { id: bookingId, depositVnd } = createdBody.data as { id: number; depositVnd: number };

    await signIn(owner, "mai@gearloop.local");
    expect((await owner.request.post(`/api/bookings/${bookingId}/approve`)).status()).toBe(200);
    const ownerHandover = (await (await owner.request.get(`/api/bookings/${bookingId}/handover`)).json()) as {
      data: { handoverOtc: { pickup: { counterpartyCode: string } } };
    };
    const pickupPhoto = await uploadEvidence(renter, bookingId, "PICKUP");
    expect((await renter.request.post(`/api/bookings/${bookingId}/pickup`, { data: {
      otcCode: ownerHandover.data.handoverOtc.pickup.counterpartyCode,
      capturedAt: new Date().toISOString(), note: "Thiết bị nguyên vẹn khi nhận",
      entries: checklist.map(({ id }, index) => ({ checklistItemId: id, state: "OK", photoUrl: index === 0 ? pickupPhoto : null })),
    } })).status()).toBe(200);
    const renterHandover = (await (await renter.request.get(`/api/bookings/${bookingId}/handover`)).json()) as {
      data: { handoverOtc: { return: { counterpartyCode: string } } };
    };
    const returnPhoto = await uploadEvidence(owner, bookingId, "RETURN");
    expect((await owner.request.post(`/api/bookings/${bookingId}/return`, { data: {
      otcCode: renterHandover.data.handoverOtc.return.counterpartyCode,
      capturedAt: new Date().toISOString(), note: "Phát hiện vết xước khi trả",
      entries: checklist.map(({ id }, index) => ({
        checklistItemId: id, state: index === 0 ? "NOT_OK" : "OK",
        note: index === 0 ? "Vết xước trên thân thiết bị" : null, photoUrl: index === 0 ? returnPhoto : null,
      })),
    } })).status()).toBe(200);

    await owner.goto("/requests");
    await owner.locator(`#booking-${bookingId}`).getByRole("link", { name: "Xem biên bản giao nhận" }).click();
    await expect(owner).toHaveURL(`/bookings/${bookingId}/handover`);
    await owner.getByLabel("Hạng mục hư hỏng").selectOption({ label: checklist[0].label });
    await owner.getByLabel("Số tiền yêu cầu (VND)").fill(String(depositVnd));
    const claimReason = "Thiết bị có vết xước mới trong biên bản trả";
    await owner.getByLabel("Lý do mở khiếu nại").fill(claimReason);
    const [openResponse] = await Promise.all([
      owner.waitForResponse((res) =>
        res.request().method() === "POST" && new URL(res.url()).pathname === "/api/claims",
      ),
      owner.getByRole("button", { name: "Gửi khiếu nại" }).click(),
    ]);
    expect(openResponse.status()).toBe(200);

    const claims = await db.damageClaim.findMany({ where: { bookingId } });
    expect(claims).toMatchObject([
      { status: "OPEN", reason: claimReason, amountRequestedVnd: depositVnd },
    ]);
    const [claim] = claims;
    const pendingClaim = owner.getByText(
      `Khiếu nại #${claim.id} · Đang chờ phân xử`, { exact: true },
    );
    await expect(pendingClaim).toBeVisible({ timeout: 15_000 });

    await owner.reload();
    await expect(owner).toHaveURL(`/bookings/${bookingId}/handover`);
    await expect(pendingClaim).toBeVisible({ timeout: 15_000 });
    await expect(owner.getByRole("button", { name: "Gửi khiếu nại" })).toHaveCount(0);

    await signIn(admin, "admin@gearloop.local");
    await admin.goto("/disputes");
    await expect(admin.getByRole("link", { name: `#${claim.id} · ${available.item.title}`, exact: true })).toBeVisible();
    const claimCard = admin.getByRole("listitem").filter({
      has: admin.getByRole("link", { name: `#${claim.id} · ${available.item.title}`, exact: true }),
    });
    await expect(claimCard).toContainText(`Số tiền yêu cầu ${formatVnd(depositVnd)}`);
    await expect(claimCard).toContainText("Người mở: Chủ thiết bị");
    await expect(claimCard.locator("time")).toHaveAttribute("datetime", claim.createdAt.toISOString());
    const openedNotice = await db.notification.findFirstOrThrow({
      where: { bookingId, code: "NTF-010", user: { email: "admin@gearloop.local" } },
    });
    await admin.goto(`/notifications?selected=${openedNotice.id}`);
    await admin.getByRole("link", { name: "Xem khiếu nại" }).click();
    await expect(admin).toHaveURL(`/disputes/${claim.id}`);
    await expect(admin.getByText("Người mở: Chủ thiết bị", { exact: false })).toBeVisible();
    await expect(admin.getByRole("complementary", { name: "Chưa đủ biên bản" })).toHaveCount(0);
    await expect(admin.getByText("Biên bản nhận đồ", { exact: true })).toBeVisible();
    await expect(admin.getByText("Biên bản trả đồ", { exact: true })).toBeVisible();
    await expect(admin.getByText(`Hạng mục khiếu nại · ${checklist[0].label}`)).toBeVisible();
    await expect(admin.getByText("Thời điểm chụp ảnh", { exact: false })).toHaveCount(2);
    const reviewResponse = admin.waitForResponse(
      (res) => res.url().endsWith(`/api/admin/claims/${claim.id}/review`) && res.request().method() === "POST",
    );
    await admin.getByRole("button", { name: "Bắt đầu xem xét" }).click();
    expect((await reviewResponse).status()).toBe(200);
    await expect(admin.getByText("Đang xem xét", { exact: true })).toBeVisible({ timeout: 10_000 });
    await admin.reload();
    await expect(admin.getByText("Đang xem xét", { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(admin.getByRole("button", { name: "Bắt đầu xem xét" })).toHaveCount(0);

    const resolvePath = `/api/admin/claims/${claim.id}/resolve`;
    const invalid = await admin.request.post(resolvePath, { data: {
      amountAwardedVnd: depositVnd, deductPercent: 150, reason: "Tỷ lệ ngoài phạm vi đã chốt",
    } });
    expect(invalid.status()).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "ERR-USR-019" });

    const deductVnd = Math.round(depositVnd * 0.4);
    const releaseVnd = depositVnd - deductVnd;
    const reason = "Đã đối chiếu bằng chứng hư hỏng ở hai biên bản";
    await admin.getByLabel("Số tiền trừ cọc (VND)").fill(String(deductVnd));
    await admin.getByLabel("Lý do phân xử").fill(reason);
    await expect(
      admin.getByText(`Trừ cọc: ${formatVnd(deductVnd)} · Hoàn lại: ${formatVnd(releaseVnd)}`, { exact: false }),
    ).toBeVisible();
    await admin.getByRole("button", { name: "Xác nhận phân xử" }).click();
    await expect(admin.getByText("Đã phân xử", { exact: true })).toBeVisible();

    const duplicate = await admin.request.post(resolvePath, { data: {
      amountAwardedVnd: 0, deductPercent: 0, reason: "Thử gửi phán quyết hoàn toàn bộ lần nữa",
    } });
    expect(duplicate.status()).toBe(409);
    expect(await duplicate.json()).toMatchObject({ code: "ERR-USR-018" });
    const resolvedNotice = await db.notification.findFirstOrThrow({
      where: { bookingId, code: "NTF-011", user: { email: "an@gearloop.local" } },
    });
    await renter.goto(`/notifications?selected=${resolvedNotice.id}`);
    await expect(renter.getByText(
      `Trừ cọc ${formatVnd(deductVnd)}, hoàn lại tiền cọc ${formatVnd(releaseVnd)}. Lý do phân xử: ${reason}.`, { exact: false },
    ).first()).toBeVisible();
    await renter.getByRole("link", { name: "Xem khiếu nại" }).click();
    await expect(renter).toHaveURL(`/bookings/${bookingId}/handover`);
    await expect(renter.getByText(`Khiếu nại #${claim.id} · Đã phân xử`)).toBeVisible();
    await expect(renter.getByText(`Trừ cọc ${formatVnd(deductVnd)} · Hoàn lại tiền cọc ${formatVnd(releaseVnd)}`)).toBeVisible();
    await expect(renter.getByText(`Lý do phân xử: ${reason}`)).toBeVisible();

    expect(await db.booking.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({ status: "RESOLVED" });
    expect(await db.depositLedger.findMany({ where: { bookingId }, orderBy: { id: "asc" } })).toMatchObject([
      { type: "DEPOSIT_HELD", amountVnd: depositVnd }, { type: "DEDUCT", amountVnd: deductVnd },
      { type: "RELEASE", amountVnd: releaseVnd },
    ]);
    expect(await db.auditLog.findMany({ where: { action: "claim.resolve", entityId: String(claim.id) } }))
      .toMatchObject([{ detail: { reason, amountAwardedVnd: deductVnd, amountReleasedVnd: releaseVnd } }]);
    expect(await db.notification.count({ where: { bookingId, code: "NTF-011" } })).toBe(2);
  } finally {
    await Promise.all([renter.close(), owner.close(), admin.close(), db.$disconnect()]);
  }
});
