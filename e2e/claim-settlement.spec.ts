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
      select: { date: true, itemId: true, item: { select: { title: true, category: { select: { checklistItems: { orderBy: { id: "asc" } } } } } } },
    });
    const date = available.date.toISOString().slice(0, 10);
    const checklist = available.item.category.checklistItems;

    await signIn(renter, "an@gearloop.local");
    const created = await renter.request.post("/api/bookings", {
      data: { itemId: available.itemId, startDate: date, endDate: date },
    });
    const createdBody = await created.json();
    expect(created.status(), JSON.stringify(createdBody)).toBe(200);
    const { id: bookingId, depositVnd } = createdBody.data as { id: number; depositVnd: number };

    await signIn(owner, "mai@gearloop.local");
    expect((await owner.request.post(`/api/bookings/${bookingId}/approve`)).status()).toBe(200);
    const pickupPhoto = await uploadEvidence(renter, bookingId, "PICKUP");
    expect((await renter.request.post(`/api/bookings/${bookingId}/pickup`, { data: {
      capturedAt: new Date().toISOString(), note: "Thiết bị nguyên vẹn khi nhận",
      entries: checklist.map(({ id }, index) => ({ checklistItemId: id, state: "OK", photoUrl: index === 0 ? pickupPhoto : null })),
    } })).status()).toBe(200);
    const returnPhoto = await uploadEvidence(owner, bookingId, "RETURN");
    expect((await owner.request.post(`/api/bookings/${bookingId}/return`, { data: {
      capturedAt: new Date().toISOString(), note: "Phát hiện vết xước khi trả",
      entries: checklist.map(({ id }, index) => ({
        checklistItemId: id, state: index === 0 ? "NOT_OK" : "OK",
        note: index === 0 ? "Vết xước trên thân thiết bị" : null, photoUrl: index === 0 ? returnPhoto : null,
      })),
    } })).status()).toBe(200);

    await owner.goto("/requests");
    await owner.locator(`#booking-${bookingId}`).getByRole("link", { name: "Xem biên bản giao nhận" }).click();
    await expect(owner).toHaveURL(`/bookings/${bookingId}/handover`);
    const returnEntry = await db.conditionReportEntry.findFirstOrThrow({
      where: { report: { bookingId, phase: "RETURN" }, state: "NOT_OK" },
      select: { id: true },
    });
    const claimReason = "Thiết bị có vết xước mới trong biên bản trả";
    const claimInput = {
      bookingId,
      conditionReportEntryId: returnEntry.id,
      reason: claimReason,
    };
    const amountInput = owner.getByLabel("Số tiền yêu cầu (VND)");
    await expect(amountInput).toHaveAttribute("min", "1");
    await expect(amountInput).toHaveAttribute("max", String(depositVnd));
    await expect(owner.getByText(`Nhập số nguyên từ 1 đến ${formatVnd(depositVnd)}.`)).toBeVisible();

    for (const amountRequestedVnd of [0, depositVnd + 1]) {
      const invalid = await owner.request.post("/api/claims", {
        data: { ...claimInput, amountRequestedVnd },
      });
      expect(invalid.status()).toBe(400);
      expect(await invalid.json()).toMatchObject({
        code: "ERR-USR-005",
        error: expect.stringContaining("Số tiền yêu cầu"),
      });
    }
    expect(await db.damageClaim.count({ where: { bookingId } })).toBe(0);
    expect(await db.notification.count({ where: { bookingId, code: "NTF-010" } })).toBe(0);

    await owner.getByLabel("Hạng mục hư hỏng").selectOption({ label: checklist[0].label });
    await amountInput.fill(String(depositVnd));
    await owner.getByLabel("Lý do mở khiếu nại").fill(claimReason);
    await owner.getByRole("button", { name: "Gửi khiếu nại" }).click();
    await expect(owner.getByText(/Khiếu nại #\d+ · Đang chờ phân xử/)).toBeVisible();
    await expect(owner.getByText(claimReason, { exact: true })).toBeVisible();
    const claim = await db.damageClaim.findFirstOrThrow({ where: { bookingId } });
    const duplicateOpenRequest = await owner.request.post("/api/claims", {
      data: { ...claimInput, amountRequestedVnd: depositVnd },
    });
    expect(duplicateOpenRequest.status()).toBe(409);
    expect(await duplicateOpenRequest.json()).toMatchObject({ code: "ERR-USR-018" });
    expect(await db.damageClaim.count({ where: { bookingId } })).toBe(1);
    expect(await db.notification.count({ where: { bookingId, code: "NTF-010" } })).toBe(2);

    await signIn(admin, "admin@gearloop.local");
    await admin.goto("/disputes");
    await expect(admin.getByRole("link", { name: `#${claim.id} · ${available.item.title}`, exact: true })).toBeVisible();
    const openedNotice = await db.notification.findFirstOrThrow({
      where: { bookingId, code: "NTF-010", user: { email: "admin@gearloop.local" } },
    });
    await admin.goto(`/notifications?selected=${openedNotice.id}`);
    await admin.getByRole("link", { name: "Xem khiếu nại" }).click();
    await expect(admin).toHaveURL(`/disputes/${claim.id}`);
    await expect(admin.getByText("Biên bản nhận đồ", { exact: true })).toBeVisible();
    await expect(admin.getByText("Biên bản trả đồ", { exact: true })).toBeVisible();
    await expect(admin.getByText(`Hạng mục khiếu nại · ${checklist[0].label}`)).toBeVisible();
    await expect(admin.getByText("Thời điểm chụp ảnh", { exact: false })).toHaveCount(2);
    await admin.getByRole("button", { name: "Bắt đầu xem xét" }).click();
    await expect(admin.getByText("Đang xem xét", { exact: true })).toBeVisible();

    const resolvePath = `/api/admin/claims/${claim.id}/resolve`;
    const invalid = await admin.request.post(resolvePath, { data: {
      amountAwardedVnd: depositVnd, deductPercent: 150, reason: "Tỷ lệ ngoài phạm vi đã chốt",
    } });
    expect(invalid.status()).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "ERR-USR-019" });

    const deductVnd = Math.round(depositVnd * 0.4);
    const releaseVnd = depositVnd - deductVnd;
    const reason = "Đã đối chiếu bằng chứng hư hỏng ở hai biên bản";
    await admin.getByLabel("Tỷ lệ trừ cọc (%)").fill("40");
    await admin.getByLabel("Lý do phân xử").fill(reason);
    await expect(admin.getByText(`Trừ cọc ${formatVnd(deductVnd)} · Hoàn cọc ${formatVnd(releaseVnd)}`)).toBeVisible();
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
      `Trừ cọc ${formatVnd(deductVnd)}, hoàn cọc ${formatVnd(releaseVnd)}.`, { exact: false },
    ).first()).toBeVisible();
    await renter.getByRole("link", { name: "Xem khiếu nại" }).click();
    await expect(renter).toHaveURL(`/bookings/${bookingId}/handover`);
    await expect(renter.getByText(`Khiếu nại #${claim.id} · Đã phân xử`)).toBeVisible();
    await expect(renter.getByText(claimReason, { exact: true })).toBeVisible();
    await expect(renter.getByText(`Trừ cọc ${formatVnd(deductVnd)} · Hoàn cọc ${formatVnd(releaseVnd)}`)).toBeVisible();

    expect(await db.booking.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({ status: "RESOLVED" });
    expect(await db.depositLedger.findMany({ where: { bookingId }, orderBy: { id: "asc" } })).toMatchObject([
      { type: "DEPOSIT_HELD", amountVnd: depositVnd }, { type: "DEDUCT", amountVnd: deductVnd },
      { type: "RELEASE", amountVnd: releaseVnd },
    ]);
    expect(await db.auditLog.findMany({ where: { action: "claim.resolve", entityId: String(claim.id) } }))
      .toMatchObject([{ detail: { reason, deductPercent: 40, amountAwardedVnd: deductVnd, amountReleasedVnd: releaseVnd } }]);
    expect(await db.notification.count({ where: { bookingId, code: "NTF-011" } })).toBe(2);
  } finally {
    await Promise.all([renter.close(), owner.close(), admin.close(), db.$disconnect()]);
  }
});
