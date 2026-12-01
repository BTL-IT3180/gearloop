"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import { formatDayRange, formatVnd } from "@/features/items/format";
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import {
  countInclusiveDays,
  parseCreateBookingInput,
  resolveBookingPricing,
  type PricingRateTier,
} from "@/lib/validation/booking";
import { DEPOSIT_MAX_PERCENT, getTodayUtcDateString } from "@/lib/validation/item";
import { AppError } from "@/server/errors";
import type { BookingView } from "@/server/services/booking.service";

export type BookingViewerState = "guest" | "renter" | "non_renter";

export interface BookingRequestFormProps {
  itemId: number;
  rateTiers: readonly PricingRateTier[];
  replacementValueVnd: number;
  depositPercent: number | null;
  availabilityWindows: readonly { from: string; to: string }[];
  viewerState: BookingViewerState;
}

export function BookingRequestForm({
  itemId,
  rateTiers,
  replacementValueVnd,
  depositPercent,
  availabilityWindows,
  viewerState,
}: BookingRequestFormProps) {
  const router = useRouter();
  const todayUtc = useMemo(() => getTodayUtcDateString(), []);
  const firstWindow = availabilityWindows[0];

  const [startDate, setStartDate] = useState(firstWindow?.from ?? "");
  const [endDate, setEndDate] = useState(firstWindow?.to ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdBooking, setCreatedBooking] = useState<BookingView | null>(null);

  const previewPricing = useMemo(() => {
    if (!startDate || !endDate || endDate < startDate) {
      return null;
    }
    const days = countInclusiveDays(startDate, endDate);
    return resolveBookingPricing({
      days,
      rateTiers,
      replacementValueVnd,
      depositPolicyPercent: depositPercent,
      depositCapPercent: DEPOSIT_MAX_PERCENT,
    });
  }, [startDate, endDate, rateTiers, replacementValueVnd, depositPercent]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    try {
      parseCreateBookingInput({ itemId, startDate, endDate }, todayUtc);
    } catch (validationError) {
      if (validationError instanceof AppError) {
        setError(validationError.message);
        return;
      }
      setError("Dữ liệu đặt thuê không hợp lệ.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, startDate, endDate }),
      });

      const payload = (await response.json()) as {
        data?: BookingView;
        error?: string;
      };

      if (!response.ok || !payload.data) {
        setError(payload.error ?? "Không thể gửi yêu cầu đặt thuê.");
        return;
      }

      setCreatedBooking(payload.data);
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại sau.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Đặt thuê thiết bị</CardTitle>
        <CardDescription>
          Chọn khung ngày cần thuê để giữ lịch và tạm giữ tiền cọc.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {viewerState === "guest" ? (
          <div className="flex flex-col gap-3">
            <p className="text-slate-600 leading-relaxed">
              Vui lòng đăng nhập bằng tài khoản người thuê (Renter) để gửi yêu cầu đặt thuê.
            </p>
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center rounded-md bg-[var(--color-brand-primary)] px-4 text-sm font-semibold text-[#192c37] hover:bg-[var(--color-brand-hover)]"
            >
              Đăng nhập để đặt thuê
            </Link>
          </div>
        ) : viewerState === "non_renter" ? (
          <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-slate-600 leading-relaxed">
            Chỉ tài khoản vai trò Người thuê (Renter) mới có thể tạo yêu cầu đặt thuê thiết bị.
          </p>
        ) : createdBooking ? (
          <div className="flex flex-col gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-950">
            <p className="font-semibold">Đã gửi yêu cầu đặt thuê #{createdBooking.id}</p>
            <dl className="flex flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-emerald-800">Trạng thái</dt>
                <dd className="font-semibold">
                  {BOOKING_STATUS_LABELS[createdBooking.status]}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-emerald-800">Khung ngày</dt>
                <dd className="font-medium">
                  {formatDayRange(createdBooking.startDate, createdBooking.endDate)} (
                  {createdBooking.days} ngày)
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-emerald-800">Tổng tiền thuê (snapshot)</dt>
                <dd className="font-semibold">{formatVnd(createdBooking.totalVnd)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-emerald-800">Tiền cọc tạm giữ</dt>
                <dd className="font-semibold">{formatVnd(createdBooking.depositVnd)}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/bookings"
                className="text-xs font-semibold text-emerald-900 underline underline-offset-2"
              >
                Xem đơn thuê của tôi
              </Link>
              <button
                type="button"
                onClick={() => setCreatedBooking(null)}
                className="text-xs font-medium text-emerald-800 hover:underline"
              >
                Đặt khung ngày khác
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
            {availabilityWindows.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-700">
                  Chọn nhanh khung ngày rảnh
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {availabilityWindows.slice(0, 3).map((slot) => (
                    <button
                      key={`${slot.from}-${slot.to}`}
                      type="button"
                      onClick={() => {
                        setStartDate(slot.from);
                        setEndDate(slot.to);
                        setError(null);
                      }}
                      className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {formatDayRange(slot.from, slot.to)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Input
              label="Ngày bắt đầu"
              name="startDate"
              type="date"
              min={todayUtc}
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
                setError(null);
              }}
              required
              fullWidth
            />

            <Input
              label="Ngày kết thúc"
              name="endDate"
              type="date"
              min={startDate || todayUtc}
              value={endDate}
              onChange={(event) => {
                setEndDate(event.target.value);
                setError(null);
              }}
              required
              fullWidth
            />

            {previewPricing && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">
                    Ước tính tiền thuê ({previewPricing.days} ngày)
                  </span>
                  <span className="font-semibold text-slate-900">
                    {formatVnd(previewPricing.totalVnd)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="text-slate-600">
                    Cọc dự kiến ({previewPricing.depositPercent}%)
                  </span>
                  <span className="font-semibold text-slate-900">
                    {formatVnd(previewPricing.depositVnd)}
                  </span>
                </div>
                <p className="mt-2 border-t border-slate-200 pt-2 text-[11px] text-slate-500">
                  Số tiền chính thức được máy chủ tính và chốt snapshot khi gửi yêu cầu.
                </p>
              </div>
            )}

            <p className="text-xs leading-relaxed text-slate-500">
              Điểm bàn giao cố định (PickupPoint) sẽ được chọn khi danh mục điểm bàn giao được kích hoạt trong hệ thống.
            </p>

            {error && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isLoading={isSubmitting}
              disabled={!startDate || !endDate}
            >
              Gửi yêu cầu đặt thuê
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
