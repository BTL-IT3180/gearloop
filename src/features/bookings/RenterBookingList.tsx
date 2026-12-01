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
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import type {
  BookingView,
  CancelBookingResult,
} from "@/server/services/booking.service";

const HOURS_48_MS = 48 * 60 * 60 * 1000;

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

export function RenterBookingList({
  bookings,
}: {
  bookings: readonly BookingView[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "warning" | "error";
    message: string;
  } | null>(null);

  async function handleCancel(bookingId: number) {
    setBusyId(bookingId);
    setFeedback(null);

    try {
      const response = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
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
          message: `Đã hủy đơn #${bookingId}. ${payload.data.warning}`,
        });
      } else {
        setFeedback({
          type: "success",
          message: `Đã hủy đơn #${bookingId}, giải phóng lịch và hoàn 100% cọc (VOID).`,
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
          className={`rounded-md border px-4 py-3 text-sm font-medium ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : feedback.type === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {feedback.message}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {bookings.map((booking) => {
          const canCancel =
            booking.status === "REQUESTED" ||
            booking.status === "DEPOSIT_HELD" ||
            booking.status === "APPROVED";
          const nearStartWarning = isWithin48Hours(booking);
          const isBusy = busyId === booking.id;

          return (
            <Card key={booking.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>
                      <Link
                        href={`/items/${booking.itemId}`}
                        className="hover:underline"
                      >
                        {booking.itemTitle}
                      </Link>
                    </CardTitle>
                    <p className="mt-1 text-xs text-slate-500">
                      Đơn #{booking.id} · {booking.categoryName} · Chủ thiết bị:{" "}
                      {booking.ownerName}
                    </p>
                  </div>
                  <Badge variant={statusVariant(booking.status)}>
                    {BOOKING_STATUS_LABELS[booking.status]}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-slate-600">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    Khung ngày:{" "}
                    <strong className="block text-sm text-slate-900">
                      {formatDayRange(booking.startDate, booking.endDate)}
                    </strong>
                    <span>({booking.days} ngày)</span>
                  </div>
                  <div>
                    Tổng tiền thuê (snapshot):{" "}
                    <strong className="block text-sm text-slate-900">
                      {formatVnd(booking.totalVnd)}
                    </strong>
                  </div>
                  <div>
                    Tiền cọc (snapshot):{" "}
                    <strong className="block text-sm text-slate-900">
                      {formatVnd(booking.depositVnd)}
                    </strong>
                  </div>
                  <div>
                    {booking.voidedDepositVnd > 0
                      ? "Đã hoàn cọc (VOID):"
                      : "Đã ghi sổ HOLD:"}{" "}
                    <strong className="block text-sm text-slate-900">
                      {formatVnd(
                        booking.voidedDepositVnd > 0
                          ? booking.voidedDepositVnd
                          : booking.heldDepositVnd,
                      )}
                    </strong>
                  </div>
                </div>

                {canCancel && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    {nearStartWarning && (
                      <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                        Cảnh báo (Q5): Lịch nhận đồ còn ≤ 48 giờ. Bạn vẫn có thể hủy và được hoàn 100% cọc.
                      </p>
                    )}
                    <Button
                      variant="danger"
                      size="sm"
                      isLoading={isBusy}
                      onClick={() => handleCancel(booking.id)}
                    >
                      Hủy đơn
                    </Button>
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
