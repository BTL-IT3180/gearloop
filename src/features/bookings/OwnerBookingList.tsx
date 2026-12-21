"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import { formatDayRange, formatVnd } from "@/features/items/format";
import { bookingListAnchor } from "@/lib/booking-anchors";
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import type {
  BookingView,
  CancelBookingResult,
} from "@/server/services/booking.service";

function statusVariant(
  status: string,
): "success" | "warning" | "danger" | "info" | "default" {
  switch (status) {
    case "APPROVED":
    case "CLOSED":
      return "success";
    case "REQUESTED":
    case "DEPOSIT_HELD":
      return "warning";
    case "PICKED_UP":
    case "RETURN_PENDING":
    case "RETURNED":
      return "info";
    case "CANCELLED":
    case "DISPUTED":
      return "danger";
    default:
      return "default";
  }
}

export function OwnerBookingList({
  bookings,
}: {
  bookings: readonly BookingView[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  async function runAction(
    bookingId: number,
    action: "approve" | "reject" | "cancel",
  ) {
    setBusyId(bookingId);
    setFeedback(null);

    const reason = reasons[bookingId]?.trim();
    try {
      const response = await fetch(`/api/bookings/${bookingId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body:
          action === "approve"
            ? undefined
            : JSON.stringify(reason ? { reason } : {}),
      });

      const payload = (await response.json()) as {
        data?: BookingView | CancelBookingResult;
        error?: string;
      };

      if (!response.ok || !payload.data) {
        setFeedback({
          type: "error",
          message: payload.error ?? "Không thể cập nhật trạng thái đơn thuê.",
        });
        return;
      }

      if (action === "approve") {
        setFeedback({
          type: "success",
          message: `Đã duyệt đơn #${bookingId} và gửi thông báo NTF-002 cho người thuê.`,
        });
      } else if (action === "reject") {
        setFeedback({
          type: "success",
          message: `Đã từ chối đơn #${bookingId}, giải phóng lịch và hoàn cọc (RELEASE).`,
        });
      } else {
        if (!("booking" in payload.data)) {
          setFeedback({
            type: "error",
            message: "Phản hồi hủy đơn không hợp lệ.",
          });
          return;
        }
        setFeedback({
          type: "success",
          message: `Đã hủy đơn #${bookingId} đã duyệt: hoàn 100% cọc, giải phóng lịch và ghi nhận strike (Q6).${
            payload.data.rentalRefundPolicyVnd > 0
              ? ` Khoản hoàn tiền thuê theo chính sách (mô phỏng): ${formatVnd(payload.data.rentalRefundPolicyVnd)}.`
              : ""
          } Voucher giảm 10% cho lượt kế tiếp đã được cấp.`,
        });
      }

      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Không thể kết nối máy chủ. Vui lòng thử lại sau.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm font-medium ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-[#ccdbd1] bg-[#edf4ef] text-[var(--color-green)]"
          }`}
        >
          {feedback.message}
        </div>
      )}

      <div className="space-y-4">
        {bookings.map((booking) => {
          const isPending =
            booking.status === "REQUESTED" || booking.status === "DEPOSIT_HELD";
          const isApproved = booking.status === "APPROVED";
          const isPickedUp = booking.status === "PICKED_UP";
          const canViewHandover =
            booking.status === "RETURN_PENDING" ||
            booking.status === "RETURNED" ||
            booking.status === "CLOSED" ||
            booking.status === "DISPUTED" ||
            booking.status === "RESOLVED";
          const isBusy = busyId === booking.id;

          return (
            <Card
              key={booking.id}
              id={bookingListAnchor(booking.id)}
              tabIndex={-1}
              className="target:outline-2 target:outline-offset-2 target:outline-[var(--color-status-warning)]"
            >
              <CardHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <CardTitle className="break-words">
                      <Link
                        href={`/items/${booking.itemId}`}
                        className="underline-offset-4 hover:text-[var(--color-green)] hover:underline"
                      >
                        {booking.itemTitle}
                      </Link>
                    </CardTitle>
                    <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
                      Đơn #{booking.id} · Người thuê:{" "}
                      <strong className="font-medium text-[var(--color-navy)]">
                        {booking.renterName}
                      </strong>
                    </p>
                  </div>
                  <Badge
                    variant={statusVariant(booking.status)}
                    className="w-fit shrink-0"
                  >
                    {BOOKING_STATUS_LABELS[booking.status]}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-[var(--color-text-muted)]">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    Khung ngày:{" "}
                    <strong className="mt-1 block text-sm text-[var(--color-navy)]">
                      {formatDayRange(booking.startDate, booking.endDate)}
                    </strong>
                    <span className="mt-1 block text-xs">({booking.days} ngày)</span>
                  </div>
                  <div>
                    Tổng tiền thuê:{" "}
                    <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                      {formatVnd(booking.totalVnd)}
                    </strong>
                  </div>
                  <div>
                    Cọc tạm giữ (HOLD):{" "}
                    <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                      {formatVnd(booking.heldDepositVnd)}
                    </strong>
                  </div>
                  <div>
                    Cọc đã hoàn:{" "}
                    <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                      {formatVnd(booking.refundedDepositVnd)}
                    </strong>
                  </div>
                  {booking.rentalRefundPolicyVnd > 0 && (
                    <div>
                      Tiền thuê đủ điều kiện hoàn (mô phỏng):{" "}
                      <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                        {formatVnd(booking.rentalRefundPolicyVnd)}
                      </strong>
                    </div>
                  )}
                </div>

                {(isPending || isApproved) && (
                  <div className="space-y-4 border-t border-[var(--color-border-subtle)] pt-4">
                    <Input
                      label={
                        isPending
                          ? "Lý do từ chối (tùy chọn)"
                          : "Lý do hủy đơn đã duyệt (tùy chọn)"
                      }
                      placeholder="Nhập lý do gửi kèm nhật ký hệ thống..."
                      value={reasons[booking.id] ?? ""}
                      onChange={(event) =>
                        setReasons((prev) => ({
                          ...prev,
                          [booking.id]: event.target.value,
                        }))
                      }
                      disabled={isBusy}
                      fullWidth
                    />

                    {isPending ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                        <Button
                          variant="primary"
                          size="sm"
                          className="min-h-10 w-full sm:w-auto"
                          isLoading={isBusy}
                          onClick={() => runAction(booking.id, "approve")}
                        >
                          Duyệt đơn
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          className="min-h-10 w-full sm:w-auto"
                          isLoading={isBusy}
                          onClick={() => runAction(booking.id, "reject")}
                        >
                          Từ chối
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs leading-5 text-amber-800">
                          Lưu ý (Q6): Hủy đơn đã duyệt sẽ hoàn 100% cọc, giải phóng lịch và ghi nhận 1 strike (không thu phạt tiền mặt).
                        </p>
                        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                          <Link
                            href={`/bookings/${booking.id}/handover`}
                            className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-brand-hover)] sm:w-auto"
                          >
                            Xem mã OTC &amp; biên bản giao nhận
                          </Link>
                          <Button
                            variant="danger"
                            size="sm"
                            className="min-h-10 w-full sm:w-auto"
                            isLoading={isBusy}
                            onClick={() => runAction(booking.id, "cancel")}
                          >
                            Hủy đơn đã duyệt
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {isPickedUp && (
                  <div className="border-t border-[var(--color-border-subtle)] pt-4">
                    <Link
                      href={`/bookings/${booking.id}/handover`}
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-brand-hover)] sm:w-auto"
                    >
                      Xác nhận trả đồ
                    </Link>
                  </div>
                )}

                {canViewHandover && (
                  <div className="flex flex-col gap-2 border-t border-[var(--color-border-subtle)] pt-4 sm:flex-row sm:flex-wrap">
                    <Link
                      href={`/bookings/${booking.id}/handover`}
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-lg border border-[var(--color-border-subtle)] bg-white px-4 py-2 text-xs font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-bg-base)] sm:w-auto"
                    >
                      Xem biên bản giao nhận
                    </Link>
                    {(booking.status === "CLOSED" ||
                      booking.status === "RESOLVED") && (
                      <Link
                        href={`/bookings/${booking.id}/handover#danh-gia`}
                        className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-brand-hover)] sm:w-auto"
                      >
                        Đánh giá lượt thuê
                      </Link>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
