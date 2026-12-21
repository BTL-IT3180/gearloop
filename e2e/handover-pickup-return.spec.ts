import { unlinkSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

// PNG 1x1 hợp lệ
const MINIMAL_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

test("completes E3-F1 pickup and E3-F2 return handover flow with uploaded PNG proof", async ({
  page,
}) => {
  const prisma = new PrismaClient();
  let bookingId: number | undefined;
  const uploadedFilenames: string[] = [];

  try {
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: "mai@gearloop.local" },
      select: { id: true },
    });
    const renter = await prisma.user.findUniqueOrThrow({
      where: { email: "an@gearloop.local" },
      select: { id: true },
    });
    const item = await prisma.item.findFirstOrThrow({
      where: { ownerId: owner.id, status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: {
        id: true,
        category: {
          select: {
            checklistItems: {
              orderBy: { id: "asc" },
              select: { id: true, label: true },
            },
          },
        },
      },
    });

    const booking = await prisma.booking.create({
      data: {
        itemId: item.id,
        renterId: renter.id,
        startDate: new Date("2030-11-01T00:00:00.000Z"),
        endDate: new Date("2030-11-03T00:00:00.000Z"),
        status: "APPROVED",
        totalVnd: 750_000,
        depositVnd: 19_250_000,
      },
      select: { id: true },
    });
    bookingId = booking.id;

    // 0. Owner mở /requests -> bấm link trên đơn APPROVED để xem mã xác thực nhận đồ (OTC)
    await signIn(page, "mai@gearloop.local");
    await page.goto("/requests");
    await page
      .locator(`#booking-${bookingId}`)
      .getByRole("link", {
        name: "Xem mã OTC & biên bản giao nhận",
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(`/bookings/${bookingId}/handover`);
    const pickupOtcRegion = page.getByRole("region", {
      name: "Mã xác thực nhận đồ (OTC)",
    });
    await expect(pickupOtcRegion).toBeVisible();
    const otcIssueLog = await prisma.auditLog.findFirstOrThrow({
      where: {
        entity: "Booking",
        entityId: String(bookingId),
        action: "booking.handover_otc.issue",
      },
    });
    const otcPair = otcIssueLog.detail as {
      pickup: { code: string };
      return: { code: string };
    };
    await expect(pickupOtcRegion).toContainText(otcPair.pickup.code);
    await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await expect(page).toHaveURL("/");

    // 1. Renter mở /bookings -> đi tới /bookings/:id/handover
    await signIn(page, "an@gearloop.local");
    await page.goto("/bookings");
    const renterCard = page.locator(`#booking-${bookingId}`);
    await renterCard
      .getByRole("link", { name: "Xác nhận nhận đồ", exact: true })
      .click();
    await expect(page).toHaveURL(`/bookings/${bookingId}/handover`);
    await expect(
      page.getByRole("heading", {
        name: `Biên bản giao nhận · Đơn #${bookingId}`,
      }),
    ).toBeVisible();

    // Kiểm tra gate: bấm gửi khi chưa điền checklist -> ERR-USR-013
    const pickupSubmit = page.getByRole("button", {
      name: "Xác nhận nhận đồ",
      exact: true,
    });
    const pickupForm = page.locator("form").filter({ has: pickupSubmit });
    await expect(
      pickupForm.getByLabel("Thời điểm chụp ảnh thực tế"),
    ).not.toHaveValue("");
    await pickupSubmit.click();
    await expect(pickupForm.getByRole("alert")).toContainText(
      "Vui lòng hoàn thành biên bản tình trạng thiết bị trước khi tiếp tục.",
    );

    await pickupForm
      .getByLabel("Mã xác thực nhận đồ (OTC)")
      .fill(otcPair.pickup.code);

    // Chọn OK cho tất cả mục checklist và upload ảnh PNG cho mục đầu tiên
    const checklistItems = item.category.checklistItems;
    for (const checklistItem of checklistItems) {
      const fieldset = page.locator("fieldset", {
        hasText: checklistItem.label,
      });
      await fieldset.getByRole("radio", { name: "Đạt (OK)" }).check();
    }

    const firstFieldset = page.locator("fieldset", {
      hasText: checklistItems[0].label,
    });
    const uploadResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/uploads/condition-photos") &&
        res.request().method() === "POST",
    );
    await firstFieldset.locator('input[type="file"]').setInputFiles({
      name: "pickup-proof.png",
      mimeType: "image/png",
      buffer: MINIMAL_PNG_BUFFER,
    });
    const uploadResponse = await uploadResponsePromise;
    expect(uploadResponse.status()).toBe(200);
    const uploadJson = (await uploadResponse.json()) as {
      data?: { filename: string; url: string };
    };
    if (uploadJson.data?.filename) {
      uploadedFilenames.push(uploadJson.data.filename);
    }
    expect(uploadJson.data?.url).toMatch(/^\/api\/uploads\/condition-photos\//);
    await expect(firstFieldset.getByText("Tệp đã tải lên (pickup-proof.png)")).toBeVisible();

    await pickupSubmit.click();
    await expect(
      page.getByText("Biên bản nhận đồ (PICKUP)", { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Đang thuê", { exact: true })).toBeVisible();

    // 2. Owner đăng xuất/đăng nhập -> /requests -> Xác nhận trả đồ
    await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await expect(page).toHaveURL("/");
    await signIn(page, "mai@gearloop.local");
    await page.goto("/requests");
    const ownerCard = page.locator(`#booking-${bookingId}`);
    await ownerCard
      .getByRole("link", { name: "Xác nhận trả đồ", exact: true })
      .click();
    await expect(page).toHaveURL(`/bookings/${bookingId}/handover`);

    // Biên bản PICKUP đã khóa hiển thị song song để Owner đối chiếu
    await expect(
      page.getByText("Biên bản nhận đồ (PICKUP)", { exact: true }),
    ).toBeVisible();

    const returnSubmit = page.getByRole("button", {
      name: "Xác nhận đã nhận lại đồ",
      exact: true,
    });
    const returnForm = page.locator("form").filter({ has: returnSubmit });
    await expect(
      returnForm.getByLabel("Thời điểm chụp ảnh thực tế"),
    ).not.toHaveValue("");

    await returnForm
      .getByLabel("Mã xác thực trả đồ (OTC)")
      .fill(otcPair.return.code);

    // Owner điền RETURN: mục đầu NOT_OK + ghi chú + upload PNG mới
    for (let i = 0; i < checklistItems.length; i++) {
      const fieldset = page.locator("fieldset", {
        hasText: checklistItems[i].label,
      });
      if (i === 0) {
        await fieldset.getByRole("radio", { name: "Có vấn đề (NOT_OK)" }).check();
        await fieldset
          .getByLabel("Mô tả chi tiết khuyết tật (bắt buộc)")
          .fill("Có vết xước nhẹ ở thân máy khi trả");
      } else {
        await fieldset.getByRole("radio", { name: "Đạt (OK)" }).check();
      }
    }

    const returnFirstFieldset = page.locator("fieldset", {
      hasText: checklistItems[0].label,
    });
    const returnUploadPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/uploads/condition-photos") &&
        res.request().method() === "POST",
    );
    await returnFirstFieldset.locator('input[type="file"]').setInputFiles({
      name: "return-proof.png",
      mimeType: "image/png",
      buffer: MINIMAL_PNG_BUFFER,
    });
    const returnUploadRes = await returnUploadPromise;
    expect(returnUploadRes.status()).toBe(200);
    const returnUploadJson = (await returnUploadRes.json()) as {
      data?: { filename: string; url: string };
    };
    if (returnUploadJson.data?.filename) {
      uploadedFilenames.push(returnUploadJson.data.filename);
    }

    await returnSubmit.click();

    await expect(
      page.getByText("Biên bản trả đồ (RETURN)", { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Đã trả đồ", { exact: true })).toBeVisible();
    await expect(page.getByText(/Đã xác nhận trả đồ lúc/)).toBeVisible();
  } finally {
    if (bookingId !== undefined) {
      await prisma.notification.deleteMany({ where: { bookingId } });
      // #283: biên bản tình trạng và ảnh đã gắn là append-only (trigger PostgreSQL chặn DELETE),
      // nên chỉ dọn ảnh chờ chưa gắn. Lượt thuê đã có biên bản được đóng lại để dữ liệu còn lại
      // không kích hoạt tự hoàn cọc hay khiếu nại ở các lần chạy sau.
      await prisma.conditionPhotoUpload.deleteMany({ where: { bookingId, attachedReportId: null } });
      const reportCount = await prisma.conditionReport.count({ where: { bookingId } });
      if (reportCount === 0) {
        await prisma.booking.deleteMany({ where: { id: bookingId } });
      } else {
        await prisma.booking.update({ where: { id: bookingId }, data: { status: "CLOSED" } });
      }
    }
    for (const filename of uploadedFilenames) {
      try {
        unlinkSync(
          path.join(process.cwd(), ".uploads", "condition-photos", filename),
        );
      } catch {
        // Bỏ qua nếu file đã bị xóa
      }
    }
    await prisma.$disconnect();
  }
});
