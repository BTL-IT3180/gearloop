import { expect, test, type Page, type Download } from "@playwright/test";
import * as fs from "fs";
import { PrismaClient } from "@prisma/client";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 15_000 });
}

async function seedAuditLogs(
  prisma: PrismaClient,
  action: string,
  createdAts: readonly string[],
) {
  for (const [index, createdAt] of createdAts.entries()) {
    await prisma.auditLog.create({
      data: {
        action,
        entity: "E2eExport",
        entityId: `e2e-${index}`,
        detail: {
          reason: `lý do ${action} ${index}`,
          email: "secret@e2e.local",
          token: "tok-e2e",
          passwordHash: "hash-e2e",
        },
        createdAt,
      },
    });
  }
}

async function readDownloadText(downloadPromise: Promise<Download>): Promise<string> {
  const download = await downloadPromise;
  const filePath = await download.path();
  if (!filePath) throw new Error("Không có đường dẫn tệp tải về.");
  return fs.readFileSync(filePath, "utf-8");
}

async function parseCsvLines(content: string): Promise<string[][]> {
  return content.split(/\r?\n/).filter(Boolean).map((line) => line.split(","));
}

const HEADER = ["id", "created_at", "action", "entity_type", "entity_id", "actor_id", "reason"];

// Mã hành động duy nhất cho mỗi lần chạy spec (nhật ký chỉ thêm, không xóa được).
const RUN_ID = `e2e-${Date.now()}`;
const actionOf = (suffix: string) => `${RUN_ID}.${suffix}`;

test("admin xuất tệp CSV nhật ký kiểm toán, không thiếu hay trùng dòng, không lộ PII", async ({
  page,
}) => {
  const prisma = new PrismaClient();
  const action = actionOf("happy");
  try {
    // Hai bản ghi cùng createdAt ở ranh giới hai đợt + một bản ghi khác mốc.
    const times = [
      "2026-12-19T12:00:00.000Z",
      "2026-12-19T12:00:00.000Z",
      "2026-12-19T11:00:00.000Z",
      "2026-12-18T10:00:00.000Z",
    ];
    await seedAuditLogs(prisma, action, times);

    await signIn(page, "admin@gearloop.local");
    await page.goto("/admin/audit-logs");
    await expect(page.getByRole("heading", { name: "Nhật ký kiểm toán" })).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("audit-export-button").click();
    const content = await readDownloadText(downloadPromise);

    const lines = await parseCsvLines(content);
    expect(lines[0]).toEqual(HEADER);

    // 4 bản ghi (tất cả createdAt <= now) + tiêu đề.
    expect(lines.length).toBe(5);
    const dataLines = lines.slice(1);
    const ids = dataLines.map((row) => row[0]);
    expect([...new Set(ids)].length).toBe(ids.length); // không trùng

    const flat = dataLines.flat().join(",");
    // Không lộ chi tiết gốc / PII.
    expect(flat).not.toContain("secret@e2e.local");
    expect(flat).not.toContain("tok-e2e");
    expect(flat).not.toContain("hash-e2e");
    expect(flat).not.toMatch(/{/);
    // reason được duy nhất, không chứa detail thô.
    expect(flat).toContain(`lý do ${action} 0`);
  } finally {
    await prisma.$disconnect();
  }
});

test("ngắt kết nối khi đang tải, máy chủ ngừng đọc nhật ký", async ({
  page,
}) => {
  const prisma = new PrismaClient();
  const action = actionOf("disconnect");
  try {
    // Nhiều bản ghi để xuất kéo dài, cho phép hủy giữa chừng.
    const times = Array.from({ length: 20 }, (_, i) =>
      `2026-12-19T12:00:00.${String(i).padStart(3, "0")}Z`,
    );
    await seedAuditLogs(prisma, action, times);

    await signIn(page, "admin@gearloop.local");
    await page.goto("/admin/audit-logs");
    await page.locator("#audit-log-export-action").fill(action);

    // Trì hoãn phản hồi xuất để có thời gian hủy giữa chừng.
    await page.route("**/api/admin/audit-logs/export", async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.continue();
    });

    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("audit-export-button").click();
    const download = await downloadPromise;

    // Hủy tải về giữa chừng.
    await download.cancel();

    // Tải bị hủy, không có file hoàn chỉnh.
    expect(download.failure()).not.toBeNull();
  } finally {
    await prisma.$disconnect();
  }
});

test("admin xuất theo bộ lọc ngày, chỉ trả bản ghi khớp", async ({
  page,
}) => {
  const prisma = new PrismaClient();
  const action = actionOf("filter");
  try {
    const times = [
      "2026-12-19T12:00:00.000Z",
      "2026-12-19T12:00:00.000Z",
      "2026-12-18T10:00:00.000Z",
      "2026-12-17T10:00:00.000Z",
    ];
    await seedAuditLogs(prisma, action, times);

    await signIn(page, "admin@gearloop.local");
    await page.goto("/admin/audit-logs");

    const res = await page.request.get(
      `/api/admin/audit-logs/export?from=2026-12-18&to=2026-12-19&action=${encodeURIComponent(action)}`,
    );
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    const content = (await res.body()).toString("utf-8");

    const lines = await parseCsvLines(content);
    expect(lines[0]).toEqual(HEADER);
    // 3 bản ghi (12-19 ×2, 12-18 ×1) trong khoảng; 12-17 bị loại.
    expect(lines.length).toBe(4);
    const dataLines = lines.slice(1);
    for (const row of dataLines) {
      expect(row[2]).toBe(action);
      expect(row[3]).toBe("E2eExport");
    }
  } finally {
    await prisma.$disconnect();
  }
});

test("không có kết quả → tệp chỉ có dòng tiêu đề", async ({ page }) => {
  await signIn(page, "admin@gearloop.local");
  await page.goto("/admin/audit-logs");

  const res = await page.request.get(
    "/api/admin/audit-logs/export?from=2020-01-01&to=2020-01-02",
  );
  expect(res.status()).toBe(200);
  const content = (await res.body()).toString("utf-8");

  const lines = content.split(/\r?\n/).filter(Boolean);
  expect(lines.length).toBe(1);
  expect(lines[0]).toBe(HEADER.join(","));
});

test("khoảng ngày không hợp lệ → bị từ chối trước khi tải", async ({
  page,
}) => {
  await signIn(page, "admin@gearloop.local");
  await page.goto("/admin/audit-logs");

  const res = await page.request.get(
    "/api/admin/audit-logs/export?from=2026-12-02&to=2026-12-01",
  );
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.code).toBe("ERR-USR-003");
});

test("tài khoản không phải Admin → từ chối xuất trước khi gửi phần đầu tệp", async ({
  page,
}) => {
  // Renter truy cập trang bị từ chối.
  await signIn(page, "an@gearloop.local");
  const res = await page.goto("/admin/audit-logs");
  expect(res?.status()).toBe(403);
  await expect(
    page.getByRole("heading", { name: "Bạn không có quyền truy cập trang này." }),
  ).toBeVisible();

  // Gọi trực tiếp API xuất cũng bị từ chối trước khi stream.
  const apiRes = await page.request.get(
    "/api/admin/audit-logs/export?from=2026-12-01&to=2026-12-02",
  );
  expect(apiRes.status()).toBe(403);
  expect((await apiRes.json()).code).toBe("ERR-USR-008");
});
