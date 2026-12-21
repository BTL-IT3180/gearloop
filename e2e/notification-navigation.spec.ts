import { randomUUID } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const test = base.extend<{ inbox: Page }>({
  inbox: async ({ page }, runTest) => {
    const renter = await prisma.user.findUniqueOrThrow({
      where: { email: "an@gearloop.local" },
      select: { passwordHash: true },
    });
    const now = Date.now();
    const user = await prisma.user.create({
      data: {
        email: `e2e-inbox-${randomUUID()}@gearloop.local`,
        fullName: "Inbox Tester",
        passwordHash: renter.passwordHash,
        role: "RENTER",
        isActive: true,
        notifications: {
          create: ["NTF-002", "NTF-003", "NTF-006"].map((code, index) => ({
            code,
            createdAt: new Date(now - index * 60_000),
          })),
        },
      },
      select: { id: true, email: true },
    });

    try {
      await page.goto("/login");
      await page.getByLabel("Email", { exact: true }).fill(user.email);
      await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
      await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
      await expect(page).toHaveURL("/", { timeout: 15_000 });
      await page.goto("/notifications");
      await expectUnreadCount(page, 3);
      await expect(page.getByRole("listbox")).toHaveCount(1);
      await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(3);
      await runTest(page);
    } finally {
      await prisma.notification.deleteMany({ where: { userId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  },
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function expectUnreadCount(page: Page, count: number) {
  const bell = page.getByRole("button", {
    name: `Thông báo (${count} chưa đọc)`,
    exact: true,
  });
  await expect(bell).toBeVisible();
  await expect(bell).toHaveText(String(count));
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
}

const backButton = { name: "Quay lại danh sách", exact: true };

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 768, height: 1024 },
]) {
  test.describe(`Notification navigation at ${viewport.width}px`, () => {
    test.use({ viewport });

    test("keeps the read option selected and supports arrow navigation", async ({ inbox }) => {
      const list = inbox.getByRole("listbox");
      const options = list.getByRole("option");
      const selected = list.getByRole("option", { selected: true });
      await expect(selected).toHaveCount(1);
      await expect(options.first()).toHaveAttribute("aria-selected", "true");

      const second = options.nth(1);
      await second.click();
      await expectUnreadCount(inbox, 2);
      await expect(selected).toHaveCount(1);
      await expect(options.first()).toHaveAttribute("aria-selected", "false");
      await expect(second).toHaveAttribute("aria-selected", "true");
      await expect(inbox.getByRole("button", backButton)).toBeHidden();
      await expectNoHorizontalOverflow(inbox);

      await inbox.keyboard.press("ArrowDown");
      await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
      await expect(selected).toHaveCount(1);
      await inbox.keyboard.press("ArrowUp");
      await expect(second).toHaveAttribute("aria-selected", "true");
      await expect(selected).toHaveCount(1);
    });
  });
}

test.describe("Notification navigation at 390px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("opens detail and restores focus to the selected option on return", async ({ inbox }) => {
    const list = inbox.getByRole("listbox");
    const second = list.getByRole("option").nth(1);
    const back = inbox.getByRole("button", backButton);
    await expect(back).toBeHidden();
    await expectNoHorizontalOverflow(inbox);

    await second.click();
    await expect(back).toBeVisible();
    await expect(list).toBeHidden();
    await expectUnreadCount(inbox, 2);
    await expectNoHorizontalOverflow(inbox);

    await back.click();
    await expect(back).toBeHidden();
    await expect(second).toBeFocused();
    await expect(second).toHaveAttribute("aria-selected", "true");
    await expectNoHorizontalOverflow(inbox);
  });
});
