import type { BookingStatus, Role } from "@prisma/client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NotificationDetail } from "../src/features/notifications/NotificationDetail";
import {
  formatNotification,
  type NotificationBookingSnapshot,
  type NotificationCode,
  type NotificationView,
} from "../src/lib/notifications";

function detail(item: NotificationView, userRole: Role) {
  const html = renderToStaticMarkup(createElement(NotificationDetail, { item, userRole }));
  expect(html.match(/<a\b/g)).toHaveLength(1);
  return html;
}

function bookingDetail(
  code: NotificationCode,
  status: BookingStatus,
  role: Role,
  changes: Partial<NotificationBookingSnapshot> = {},
) {
  const item = formatNotification({
    id: 5,
    code,
    userId: { ADMIN: 1, OWNER: 2, RENTER: 3 }[role],
    readAt: null,
    createdAt: "2026-12-13T04:30:00.000Z",
    itemId: 9,
    bookingId: 10,
    item: null,
    booking: {
      id: 10,
      status,
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      totalVnd: 150_000,
      depositVnd: 500_000,
      rentalRefundPolicyVnd: 0,
      renter: { id: 3, fullName: "Nguyễn Văn An" },
      item: { id: 9, title: "Sony A7 III", status: "ACTIVE", ownerId: 2 },
      ...changes,
    },
  });
  return detail(item, role);
}

describe("Chi tiết thông báo đơn thuê", () => {
  it("đưa chủ thiết bị đến đúng yêu cầu chờ duyệt và chỉ nêu ngày thuê một lần", () => {
    const html = bookingDetail("NTF-001", "DEPOSIT_HELD", "OWNER");
    expect(html).toContain('href="/requests#booking-10"');
    expect(html).toContain("Xem xét yêu cầu thuê");
    expect(html).toContain("14/12/2026 · 1 ngày");
    expect(html.match(/14\/12\/2026/g)).toHaveLength(1);
    expect(html).toContain("150.000 ₫");
    expect(html).toContain("500.000 ₫");
    expect(html).toContain("đang giữ tiền cọc");
  });

  it("tính cả hai đầu của khoảng thuê và cho người thuê xác nhận nhận đồ sau khi duyệt", () => {
    const html = bookingDetail("NTF-002", "APPROVED", "RENTER", { endDate: "2026-12-16" });
    expect(html).toContain("14/12/2026 – 16/12/2026 · 3 ngày");
    expect(html).toContain('href="/bookings/10/handover"');
    expect(html).toContain("Xác nhận nhận đồ");
    expect(bookingDetail("NTF-001", "APPROVED", "OWNER")).toContain("Xem mã giao nhận");
  });

  it("chỉ chủ thiết bị xác nhận trả đồ sau khi người thuê đã nhận", () => {
    const owner = bookingDetail("NTF-007", "PICKED_UP", "OWNER");
    expect(owner).toContain('href="/bookings/10/handover"');
    expect(owner).toContain("Xác nhận trả đồ");
    const renter = bookingDetail("NTF-002", "PICKED_UP", "RENTER");
    expect(renter).toContain("Chủ thiết bị đã duyệt đơn thuê");
    expect(renter).toContain("Đang thuê");
    expect(renter).toContain("Xem biên bản giao nhận");
    expect(renter).not.toContain("Xác nhận trả đồ");
  });

  it("giải thích hạn khiếu nại sau trả đồ và không mời đánh giá khi chưa đóng đơn", () => {
    const html = bookingDetail("NTF-008", "RETURNED", "RENTER");
    expect(html).toContain("Nếu không có khiếu nại");
    expect(html).toContain("từ lúc chủ thiết bị xác nhận trả đồ");
    expect(html).toContain('href="/bookings/10/handover"');
    expect(html).not.toContain("#danh-gia");
    expect(html).not.toContain("Đã hoàn lại tiền cọc");
  });

  it.each([
    ["RENTER", "Đánh giá chủ thiết bị"],
    ["OWNER", "Đánh giá người thuê"],
  ] as const)("xác nhận đã hoàn cọc và dẫn %s đến mục đánh giá", (role, label) => {
    const html = bookingDetail("NTF-009", "CLOSED", role);
    expect(html).toContain("Đã hoàn lại tiền cọc");
    expect(html).toContain("khi hết hạn khiếu nại");
    expect(html).toContain('href="/bookings/10/handover#danh-gia"');
    expect(html).toContain(label);
  });

  it("không đề nghị duyệt đơn đã hủy, vẫn mở được đúng đơn của mỗi bên", () => {
    const owner = bookingDetail("NTF-001", "CANCELLED", "OWNER");
    expect(owner).toContain("không mở thao tác duyệt/từ chối.");
    expect(owner).toContain('href="/requests#booking-10"');
    expect(owner).toContain("Xem đơn thuê #10");
    const renter = bookingDetail("NTF-006", "CANCELLED", "RENTER", { rentalRefundPolicyVnd: 75_000 });
    expect(renter).toContain('href="/bookings#booking-10"');
    expect(renter).toContain("Xem đơn thuê #10");
    expect(renter).toContain("Chủ thiết bị đã hủy đơn thuê");
    expect(renter).toContain("Tiền thuê đủ điều kiện hoàn (mô phỏng): 75.000 ₫.");
    expect(renter).toContain("Bạn đã nhận Voucher 10% cho đơn thuê tiếp theo.");
    expect(renter).toContain("đã hoàn lại toàn bộ tiền cọc");
  });

  it("không hứa hoàn cọc cho đơn không yêu cầu cọc", () => {
    const html = bookingDetail("NTF-008", "RETURNED", "RENTER", { depositVnd: 0 });
    expect(html).toContain("không yêu cầu đặt cọc");
    expect(html).not.toContain("hoàn lại tiền cọc");
    expect(html).not.toContain("đang giữ tiền cọc");
  });

  it("không hứa hoàn tự động khi đang tranh chấp, mở đúng hồ sơ cho quản trị viên", () => {
    const html = bookingDetail("NTF-010", "DISPUTED", "ADMIN", {
      claims: [{ id: 7, status: "OPEN", amountAwardedVnd: null }],
    });
    expect(html).toContain("chờ phân xử");
    expect(html).not.toContain("tự động hoàn");
    expect(html).toContain('href="/disputes/7"');
    expect(html).toContain("Xem khiếu nại");
    const renter = bookingDetail("NTF-008", "DISPUTED", "RENTER");
    expect(renter).toContain('href="/bookings/10/handover"');
    expect(renter).toContain("Xem khiếu nại");
    expect(renter).not.toContain("tự động hoàn");
  });

  it("giữ nguyên số tiền, lý do và liên kết khiếu nại sau phân xử", () => {
    const html = bookingDetail("NTF-011", "RESOLVED", "RENTER", {
      claims: [{ id: 7, status: "RESOLVED", amountAwardedVnd: 200_000, resolutionReason: "Trầy ống kính" }],
    });
    expect(html).toContain("Trừ cọc 200.000 ₫, hoàn lại tiền cọc 300.000 ₫. Lý do phân xử: Trầy ống kính.");
    expect(html).toContain('href="/bookings/10/handover"');
    expect(html).toContain("Xem khiếu nại");
    expect(html).not.toContain("tự động hoàn");
  });
});

describe("Chi tiết thông báo thiết bị", () => {
  it.each([
    ["NTF-014", "ACTIVE", "RENTER", "/items/9", "Xem thiết bị"],
    ["NTF-014", "ARCHIVED", "RENTER", "/items", "Tìm thiết bị khác"],
    ["NTF-013", "SUSPENDED", "OWNER", "/my-items", "Xem thiết bị của tôi"],
  ] as const)("%s mở đúng nơi cho thiết bị %s", (code, status, role, href, label) => {
    const html = detail(formatNotification({
      id: 5,
      userId: role === "OWNER" ? 2 : 3,
      code,
      itemId: 9,
      bookingId: null,
      booking: null,
      item: { id: 9, title: "Sony A7 III", status },
      readAt: null,
      createdAt: "2026-12-13T04:30:00.000Z",
    }), role);
    expect(html).toContain(`href="${href}"`);
    expect(html).toContain(label);
    expect(html.match(/Sony A7 III/g)).toHaveLength(1);
    if (status === "ACTIVE") expect(html).toContain("kiểm tra lịch còn trống trước khi đặt thuê");
    if (status === "ARCHIVED") expect(html).toContain("Trạng thái tin đăng: Đã lưu trữ.");
  });
});
