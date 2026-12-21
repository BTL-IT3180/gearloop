import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/server/db/client";
import {
  listNotificationPage,
  type NotificationActor,
} from "../src/server/services/notification.service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

describe("listNotificationPage", () => {
  let actor: NotificationActor;
  let other: NotificationActor;
  let unreadIds: number[];
  let readIds: number[];
  const userIds: number[] = [];

  beforeAll(async () => {
    requireTestDatabaseUrl();
    const users = await prisma.user.createManyAndReturn({
      data: ["Inbox", "Other"].map((fullName) => ({
        fullName,
        email: `notification-${randomUUID()}@example.test`,
        passwordHash: "disabled",
      })),
      select: { id: true, role: true },
    });
    userIds.push(...users.map(({ id }) => id));
    [actor, other] = users;

    const older = new Date("2026-12-01T00:00:00Z");
    const newer = new Date("2026-12-02T00:00:00Z");
    const rows = await prisma.notification.createManyAndReturn({
      data: [
        ...Array.from({ length: 101 }, (_, index) => ({
          userId: actor.id,
          code: "NTF-014",
          createdAt: index < 50 ? newer : older,
          readAt: index < 50 ? newer : null,
        })),
        { userId: other.id, code: "NTF-014", createdAt: newer },
      ],
      select: { id: true, userId: true, readAt: true },
    });
    const own = rows.filter((row) => row.userId === actor.id).sort((a, b) => b.id - a.id);
    unreadIds = own.filter((row) => !row.readAt).map((row) => row.id);
    readIds = own.filter((row) => row.readAt).map((row) => row.id);
  });

  afterAll(async () => {
    if (!userIds.length) return;
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { userId: { in: userIds } } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    ]);
  });

  it("rejects an unauthenticated request", async () => {
    await expect(listNotificationPage(null, 1, false)).rejects.toMatchObject({ status: 401 });
  });

  it("orders by time then descending ID and clamps to the user's last page", async () => {
    const first = await listNotificationPage(actor, Number.NaN, false);
    expect(first).toMatchObject({ page: 1, pageCount: 3, total: 101, unreadCount: 51 });
    expect(first.items.map(({ id }) => id)).toEqual(readIds);

    const last = await listNotificationPage(actor, 999, false);
    expect(last).toMatchObject({ page: 3, pageCount: 3, total: 101, unreadCount: 51 });
    expect(last.items.map(({ id }) => id)).toEqual(unreadIds.slice(50));
  });

  it("filters before paging, including unread messages older than the newest 50", async () => {
    const first = await listNotificationPage(actor, -1, true);
    expect(first).toMatchObject({ page: 1, pageCount: 2, total: 101, unreadCount: 51 });
    expect(first.items.map(({ id }) => id)).toEqual(unreadIds.slice(0, 50));

    const last = await listNotificationPage(actor, 3, true);
    expect(last).toMatchObject({ page: 2, pageCount: 2, total: 101, unreadCount: 51 });
    expect(last.items.map(({ id }) => id)).toEqual(unreadIds.slice(50));
  });

  it("keeps the inbox total when the unread view is empty", async () => {
    await prisma.notification.updateMany({ where: { userId: other.id }, data: { readAt: new Date() } });
    await expect(listNotificationPage(other, 2, true)).resolves.toEqual({
      items: [], unreadCount: 0, total: 1, page: 1, pageCount: 1,
    });
  });
});
