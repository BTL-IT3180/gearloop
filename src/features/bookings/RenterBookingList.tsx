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
} from "@/components/ui";
import { formatDayRange, formatVnd } from "@/features/items/format";
import { bookingListAnchor } from "@/lib/booking-anchors";
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import type {
  BookingView,
  CancelBookingResult,
} from "@/server/services/booking.service";

const HOURS_48_MS = 48 * 60 * 60 * 1000;
const CANCEL_REASON_MAX_LENGTH = 500;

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

function isWithin48Hours(booking: BookingView): boolean {
  if (booking.status !== "APPROVED") return false;
  const startMs = new Date(`${booking.startDate}T00:00:00.000Z`).getTime();
  return startMs - Date.now() <= HOURS_48_MS;
}

function isPastPickupStart(booking: BookingView): boolean {
  const startMs = new Date(`${booking.startDate}T00:00:00.000Z`).getTime();
  return startMs <= Date.now();
}

export function RenterBookingList({
  bookings,
}: {
  bookings: readonly BookingView[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [cancelReasons, setCancelReasons] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "warning" | "error";
    message: string;
  } | null>(null);

  async function handleCancel(bookingId: number) {
    setBusyId(bookingId);
    setFeedback(null);
    const reason = cancelReasons[bookingId]?.trim() ?? "";

    try {
      const response = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Lý do không bắt buộc (#295): chỉ gửi khi người thuê có nhập.
        body: JSON.stringify(reason ? { reason } : {}),
      });

      const payload = (await response.json()) as {
        data?: CancelBookingResult;
        error?: string;
      };

      if (!response.ok || !payload.data) {
        setFeedback({
          type: "error",
          message: payload.error ?? "Không thể hủy đơn thuê.",
        });
        return;
      }

      if (payload.data.warning) {
        setFeedback({
          type: "warning",
          message: `Đã hủy đơn #${bookingId}. ${payload.data.warning}${
            payload.data.rentalRefundPolicyVnd > 0
              ? ` Khoản hoàn tiền thuê theo chính sách (mô phỏng): ${formatVnd(payload.data.rentalRefundPolicyVnd)}.`
              : ""
          }`,
        });
      } else {
        setFeedback({
          type: "success",
          message: `Đã hủy đơn #${bookingId}, giải phóng lịch và hoàn 100% cọc (RELEASE).${
            payload.data.rentalRefundPolicyVnd > 0
              ? ` Khoản hoàn tiền thuê theo chính sách (mô phỏng): ${formatVnd(payload.data.rentalRefundPolicyVnd)}.`
              : ""
          }`,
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
              : feedback.type === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-[var(--color-status-success-border)] bg-[var(--color-status-success-surface)] text-[var(--color-green)]"
          }`}
        >
          {feedback.message}
        </div>
      )}

      <div className="space-y-4">
        {bookings.map((booking) => {
          const canCancel =
            booking.status === "REQUESTED" ||
            booking.status === "DEPOSIT_HELD" ||
            booking.status === "APPROVED";
          const canConfirmPickup = booking.status === "APPROVED";
          const canViewHandover =
            booking.status === "PICKED_UP" ||
            booking.status === "RETURN_PENDING" ||
            booking.status === "RETURNED" ||
            booking.status === "CLOSED" ||
            booking.status === "DISPUTED" ||
            booking.status === "RESOLVED";
          const nearStartWarning = isWithin48Hours(booking);
          const pastPickupStart = isPastPickupStart(booking);
          const isConfirmingLateCancel = confirmCancelId === booking.id;
          const lateRefundVnd = pastPickupStart
            ? 0
            : Math.floor((booking.totalVnd * 50) / 100);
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
                      Đơn #{booking.id} · {booking.categoryName} · Chủ thiết bị:{" "}
                      {booking.ownerName}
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
                    Tổng tiền thuê (snapshot):{" "}
                    <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                      {formatVnd(booking.totalVnd)}
                    </strong>
                  </div>
                  {booking.voucherDiscountVnd > 0 && (
                    <div>
                      Giảm voucher{" "}
                      {booking.appliedVoucherCode
                        ? `(${booking.appliedVoucherCode})`
                        : ""}
                      :{" "}
                      <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                        {formatVnd(booking.voucherDiscountVnd)}
                      </strong>
                    </div>
                  )}
                  {booking.rentalRefundPolicyVnd > 0 && (
                    <div>
                      Tiền thuê đủ điều kiện hoàn (mô phỏng):{" "}
                      <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                        {formatVnd(booking.rentalRefundPolicyVnd)}
                      </strong>
                    </div>
                  )}
                  <div>
                    Tiền cọc (snapshot):{" "}
                    <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                      {formatVnd(booking.depositVnd)}
                    </strong>
                  </div>
                  <div>
                    {booking.refundedDepositVnd > 0
                      ? "Đã hoàn cọc:"
                      : "Đã ghi sổ HOLD:"}{" "}
                    <strong className="mt-1 block text-sm text-[var(--color-navy)] tabular-nums">
                      {formatVnd(
                        booking.refundedDepositVnd > 0
                          ? booking.refundedDepositVnd
                          : booking.heldDepositVnd,
                      )}
                    </strong>
                  </div>
                </div>

                {booking.issuedVoucher && (
                  <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-3">
                    Voucher cho lượt thuê kế tiếp:{" "}
                    <strong className="font-mono text-[var(--color-navy)]">
                      {booking.issuedVoucher.code}
                    </strong>
                    <span className="mt-1 block text-xs">
                      Giảm {booking.issuedVoucher.discountPercent}%, tự áp dụng một lần khi gửi yêu cầu kế tiếp.
                      {booking.issuedVoucher.redeemedBookingId
                        ? ` Đã dùng cho đơn #${booking.issuedVoucher.redeemedBookingId}.`
                        : " Chưa dùng."}
                    </span>
                  </div>
                )}

                {canCancel && (
                  <div className="space-y-3 border-t border-[var(--color-border-subtle)] pt-4">
                    {nearStartWarning && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
                        Cảnh báo hủy muộn (ERR-USR-021): Lịch nhận đồ còn ≤ 48 giờ. Bạn vẫn có thể hủy: cọc được hoàn 100%, tiền thuê mô phỏng hoàn {pastPickupStart ? "0%" : "50%"}.
                      </p>
                    )}
                    <label className="block text-xs font-medium text-[var(--color-navy)]">
                      Lý do hủy (không bắt buộc)
                      <textarea
                        rows={2}
                        maxLength={CANCEL_REASON_MAX_LENGTH}
                        value={cancelReasons[booking.id] ?? ""}
                        onChange={(event) => {
                          const value = event.target.value;
                          setCancelReasons((prev) => ({ ...prev, [booking.id]: value }));
                        }}
                        disabled={isBusy}
                        className="mt-1 block w-full rounded-lg border border-[var(--color-border-control)] bg-white px-3 py-2 text-sm font-normal text-[var(--color-text-main)]"
                      />
                    </label>
                    {isConfirmingLateCancel ? (
                      <div
                        role="alertdialog"
                        aria-label={`Xác nhận hủy muộn đơn #${booking.id}`}
                        className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-5 text-amber-950"
                      >
                        <p className="font-semibold">
                          Xác nhận hủy đơn muộn ≤ 48 giờ (ERR-USR-021)
                        </p>
                        <p>
                          Cọc được hoàn 100% ({formatVnd(booking.depositVnd)}). Tiền thuê hoàn theo chính sách mô phỏng:{" "}
                          <strong>
                            {pastPickupStart ? "0%" : "50%"} ({formatVnd(lateRefundVnd)})
                          </strong>
                          . Thao tác này không thể hoàn tác.
                        </p>
                        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                          <Button
                            variant="danger"
                            size="sm"
                            className="min-h-10 w-full sm:w-auto"
                            isLoading={isBusy}
                            onClick={() => {
                              setConfirmCancelId(null);
                              void handleCancel(booking.id);
                            }}
                          >
                            Xác nhận hủy đơn
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-10 w-full sm:w-auto"
                            disabled={isBusy}
                            onClick={() => setConfirmCancelId(null)}
                          >
                            Giữ lại đơn
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                        {canConfirmPickup && (
                          <Link
                            href={`/bookings/${booking.id}/handover`}
                            className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-brand-hover)] sm:w-auto"
                          >
                            Xác nhận nhận đồ
                          </Link>
                        )}
                        <Button
                          variant="danger"
                          size="sm"
                          className="min-h-10 w-full sm:w-auto"
                          isLoading={isBusy}
                          onClick={() => {
                            if (nearStartWarning) {
                              setConfirmCancelId(booking.id);
                            } else {
                              void handleCancel(booking.id);
                            }
                          }}
                        >
                          Hủy đơn
                        </Button>
                      </div>
                    )}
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
