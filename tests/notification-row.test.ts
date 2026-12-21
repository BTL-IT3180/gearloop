import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NotificationRow } from "@/features/notifications/NotificationRow";
import { formatDateTime } from "@/lib/format";
import { formatNotification, type NotificationCode } from "@/lib/notifications";

const createdAt = "2026-08-03T18:20:00.000Z";

function renderRow(code: NotificationCode, readAt: string | null = null) {
  const item = formatNotification({
    id: 1,
    userId: 2,
    code,
    createdAt,
    readAt,
    itemId: 9,
    item: null,
    bookingId: 55,
    booking: {
      id: 55,
      status: "CLOSED",
      startDate: "2026-08-08",
      endDate: "2026-08-11",
      totalVnd: 500000,
      depositVnd: 2000000,
      rentalRefundPolicyVnd: 0,
      renter: { id: 2, fullName: "Minh Anh" },
      item: { id: 9, title: "Sony A7 III", status: "ARCHIVED" },
    },
  });
  return renderToStaticMarkup(createElement(NotificationRow, { item }));
}

describe("NotificationRow", () => {
  it.each([
    ["NTF-002", "Đã được duyệt"],
    ["NTF-003", "Bị từ chối"],
    ["NTF-008", "Đã trả đồ"],
    ["NTF-009", "Đã hoàn lại tiền cọc"],
  ] as const)("%s giữ đúng sự kiện khi đơn đã đóng", (code, label) => {
    const html = renderRow(code);
    expect(html.match(new RegExp(label, "gi"))).toEqual([label]);
    expect(html.match(/Sony A7 III/g)).toEqual(["Sony A7 III"]);
    expect(html).toContain("Minh Anh");
    expect(html).toContain("08/08/2026 – 11/08/2026");
    expect(html).not.toMatch(/Hoàn tất|Đã lưu trữ|Trạng thái|NTF-/);
  });

  it("chỉ nhấn mạnh thông báo chưa đọc và không thêm nhãn đã đọc", () => {
    const unread = renderRow("NTF-002");
    const read = renderRow("NTF-002", "2026-08-04T00:00:00.000Z");
    expect(unread).toContain("Chưa đọc");
    expect(unread).toContain("font-bold");
    expect(read).not.toMatch(/Chưa đọc|Đã đọc|font-bold/);
    expect(read).toContain("Đã được duyệt");
  });

  it("cung cấp thời điểm đầy đủ theo giờ Việt Nam ngay từ HTML máy chủ", () => {
    const html = renderRow("NTF-008");
    expect(html.toLowerCase()).toContain(`datetime="${createdAt.toLowerCase()}"`);
    expect(html).toContain(`aria-label="${formatDateTime(createdAt)}"`);
  });
});
