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
          message: `Đã từ chối đơn #${bookingId}, giải phóng lịch và hoàn cọc (VOID).`,
        });
      } else {
        setFeedback({
          type: "success",
          message: `Đã hủy đơn #${bookingId} đã duyệt: hoàn 100% cọc, giải phóng lịch và ghi nhận strike (Q6).`,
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
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {feedback.message}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {bookings.map((booking) => {
          const isPending =
            booking.status === "REQUESTED" || booking.status === "DEPOSIT_HELD";
          const isApproved = booking.status === "APPROVED";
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
                      Đơn #{booking.id} · Người thuê:{" "}
                      <strong className="text-slate-700">
                        {booking.renterName}
                      </strong>
                    </p>
                  </div>
                  <Badge variant={statusVariant(booking.status)}>
                    {BOOKING_STATUS_LABELS[booking.status]}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs text-slate-600">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    Khung ngày:{" "}
                    <strong className="block text-sm text-slate-900">
                      {formatDayRange(booking.startDate, booking.endDate)}
                    </strong>
                    <span>({booking.days} ngày)</span>
                  </div>
                  <div>
                    Tổng tiền thuê:{" "}
                    <strong className="block text-sm text-slate-900">
                      {formatVnd(booking.totalVnd)}
                    </strong>
                  </div>
                  <div>
                    Cọc tạm giữ (HOLD):{" "}
                    <strong className="block text-sm text-slate-900">
                      {formatVnd(booking.heldDepositVnd)}
                    </strong>
                  </div>
                  <div>
                    Cọc đã hoàn (VOID):{" "}
                    <strong className="block text-sm text-slate-900">
                      {formatVnd(booking.voidedDepositVnd)}
                    </strong>
                  </div>
                </div>

                {(isPending || isApproved) && (
                  <div className="space-y-3 border-t border-slate-100 pt-3">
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
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          isLoading={isBusy}
                          onClick={() => runAction(booking.id, "approve")}
                        >
                          Duyệt đơn
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          isLoading={isBusy}
                          onClick={() => runAction(booking.id, "reject")}
                        >
                          Từ chối
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-[11px] text-amber-800">
                          Lưu ý (Q6): Hủy đơn đã duyệt sẽ hoàn 100% cọc, giải phóng lịch và ghi nhận 1 strike (không thu phạt tiền mặt).
                        </p>
                        <Button
                          variant="danger"
                          size="sm"
                          isLoading={isBusy}
                          onClick={() => runAction(booking.id, "cancel")}
                        >
                          Hủy đơn đã duyệt
                        </Button>
                      </div>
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
