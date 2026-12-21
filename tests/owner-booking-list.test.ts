import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BookingStatus } from "@prisma/client";
import type { BookingView } from "../src/server/services/booking.service";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children: ReactNode }) =>
    createElement("a", { href, className }, children),
}));

import { OwnerBookingList } from "../src/features/bookings/OwnerBookingList";

function makeBooking(id: number, status: BookingStatus): BookingView {
  return {
    id,
    itemId: 100 + id,
    itemTitle: `Thiết bị thử #${id}`,
    categoryName: "Máy ảnh",
    ownerName: "Mai",
    renterId: 2,
    renterName: "An",
    startDate: "2030-11-01",
    endDate: "2030-11-03",
    days: 3,
    status,
    totalVnd: 900_000,
    depositVnd: 2_000_000,
    heldDepositVnd: 2_000_000,
    refundedDepositVnd: 0,
    rentalRefundPolicyVnd: 0,
    voucherDiscountVnd: 0,
    appliedVoucherCode: null,
    issuedVoucher: null,
    pickupPoint: null,
    createdAt: "2030-10-20T00:00:00.000Z",
  };
}

describe("OwnerBookingList handover links (#329)", () => {
  it("hiển thị link xem mã OTC & biên bản giao nhận trên đơn APPROVED cùng nút hủy đơn đã duyệt", () => {
    const html = renderToStaticMarkup(
      createElement(OwnerBookingList, { bookings: [makeBooking(1, "APPROVED")] }),
    );
    expect(html).toContain('href="/bookings/1/handover"');
    expect(html).toContain("Xem mã OTC &amp; biên bản giao nhận");
    expect(html).toContain("Hủy đơn đã duyệt");
  });

  it("không hiển thị link handover trên đơn DEPOSIT_HELD hoặc CANCELLED", () => {
    const html = renderToStaticMarkup(
      createElement(OwnerBookingList, {
        bookings: [makeBooking(2, "DEPOSIT_HELD"), makeBooking(3, "CANCELLED")],
      }),
    );
    expect(html).not.toContain('href="/bookings/2/handover"');
    expect(html).not.toContain('href="/bookings/3/handover"');
  });

  it("giữ nguyên link xác nhận trả đồ trên PICKED_UP và xem biên bản trên RETURNED", () => {
    const html = renderToStaticMarkup(
      createElement(OwnerBookingList, {
        bookings: [makeBooking(4, "PICKED_UP"), makeBooking(5, "RETURNED")],
      }),
    );
    expect(html).toContain('href="/bookings/4/handover"');
    expect(html).toContain("Xác nhận trả đồ");
    expect(html).toContain('href="/bookings/5/handover"');
    expect(html).toContain("Xem biên bản giao nhận");
  });
});
