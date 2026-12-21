import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("notification pagination and unread filtering stay scoped to the signed-in renter (#425)", async ({
  page,
}) => {
  const { passwordHash } = await prisma.user.findUniqueOrThrow({
    where: { email: "an@gearloop.local" },
    select: { passwordHash: true },
  });
  const createRenter = () =>
    prisma.user.create({
      data: {
        email: `e2e-pages-${randomUUID()}@gearloop.local`,
        fullName: "Pagination Tester",
        passwordHash,
        role: "RENTER",
        isActive: true,
      },
      select: { id: true, email: true },
    });
  const [user, other] = await prisma.$transaction([createRenter(), createRenter()]);
  const ownedIds = [user.id, other.id];

  try {
    const now = Date.now();
    await prisma.notification.createMany({
      data: [
        ...Array.from({ length: 50 }, (_, index) => ({
          userId: user.id,
          code: "NTF-002",
          createdAt: new Date(now - (index + 1) * 60_000),
          readAt: new Date(now),
        })),
        { userId: user.id, code: "NTF-003", createdAt: new Date(now - 51 * 60_000) },
        { userId: other.id, code: "NTF-006", createdAt: new Date(now) },
      ],
    });

    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(user.email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page).toHaveURL("/", { timeout: 15_000 });
    await page.goto("/notifications");

    const all = page.getByRole("button", { name: "Tất cả (51)", exact: true });
    const unread = page.getByRole("button", { name: "Chưa đọc (1)", exact: true });
    const rows = page.getByRole("option");
    const oldest = rows.filter({ hasText: "Bị từ chối" });
    await expect(all).toBeVisible();
    await expect(unread).toBeVisible();
    await expect(rows).toHaveCount(50);
    await expect(rows.filter({ hasText: "Đã được duyệt" })).toHaveCount(50);
    await expect(rows.filter({ hasText: "Chưa đọc" })).toHaveCount(0);

    await page.getByRole("link", { name: "Trang sau" }).click();
    await expect(rows).toHaveCount(1);
    await expect(oldest).toContainText("Chưa đọc");
    await page.getByRole("link", { name: "Trang trước" }).click();
    await expect(rows).toHaveCount(50);
    await expect(oldest).toHaveCount(0);

    await unread.click();
    await expect(rows).toHaveCount(1);
    await expect(oldest).toContainText("Chưa đọc");
    await oldest.click();
    await expect(page.getByRole("button", { name: "Chưa đọc (0)", exact: true })).toBeVisible();
    await expect(all).toBeVisible();
    await expect(rows).toHaveCount(0);
    const remaining = await prisma.notification.findMany({
      where: { userId: { in: ownedIds }, readAt: null },
      select: { userId: true },
    });
    expect(remaining).toEqual([{ userId: other.id }]);
  } finally {
    await prisma.notification.deleteMany({ where: { userId: { in: ownedIds } } });
    await prisma.user.deleteMany({ where: { id: { in: ownedIds } } });
  }
});
