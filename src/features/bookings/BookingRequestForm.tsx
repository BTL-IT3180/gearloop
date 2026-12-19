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
  Select,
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
import type { PublicPickupPoint } from "@/server/services/public-item-service";

export type BookingViewerState = "guest" | "renter" | "non_renter";

export interface BookingRequestFormProps {
  itemId: number;
  rateTiers: readonly PricingRateTier[];
  replacementValueVnd: number;
  depositPercent: number | null;
  availabilityWindows: readonly { from: string; to: string }[];
  pickupPoints: readonly PublicPickupPoint[];
  viewerState: BookingViewerState;
}

export function BookingRequestForm({
  itemId,
  rateTiers,
  replacementValueVnd,
  depositPercent,
  availabilityWindows,
  pickupPoints,
  viewerState,
}: BookingRequestFormProps) {
  const router = useRouter();
  const todayUtc = useMemo(() => getTodayUtcDateString(), []);
  const firstWindow = availabilityWindows[0];

  const [startDate, setStartDate] = useState(firstWindow?.from ?? "");
  const [endDate, setEndDate] = useState(firstWindow?.to ?? "");
  const [pickupPointId, setPickupPointId] = useState(
    pickupPoints[0] ? String(pickupPoints[0].id) : "",
  );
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

    if (!pickupPointId) {
      setError("Chủ thiết bị chưa chọn điểm nhận đồ công khai hoặc bạn chưa chọn điểm nhận đồ.");
      return;
    }

    const numericPickupPointId = Number(pickupPointId);
    try {
      parseCreateBookingInput(
        { itemId, startDate, endDate, pickupPointId: numericPickupPointId },
        todayUtc,
      );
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
        body: JSON.stringify({
          itemId,
          startDate,
          endDate,
          pickupPointId: numericPickupPointId,
        }),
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
      <CardContent className="flex flex-col gap-5 text-sm">
        {viewerState === "guest" ? (
          <div className="flex flex-col gap-4">
            <p className="leading-6 text-[var(--color-text-muted)]">
              Vui lòng đăng nhập bằng tài khoản người thuê (Renter) để gửi yêu cầu đặt thuê.
            </p>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-brand-hover)]"
            >
              Đăng nhập để đặt thuê
            </Link>
          </div>
        ) : viewerState === "non_renter" ? (
          <p className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-4 leading-6 text-[var(--color-text-muted)]">
            Chỉ tài khoản vai trò Người thuê (Renter) mới có thể tạo yêu cầu đặt thuê thiết bị.
          </p>
        ) : createdBooking ? (
          <div className="flex flex-col gap-4 rounded-lg border border-[#ccdbd1] bg-[#edf4ef] p-4 text-[var(--color-navy)]">
            <p className="font-semibold text-[var(--color-green)]">
              Đã gửi yêu cầu đặt thuê #{createdBooking.id}
            </p>
            <dl className="flex flex-col gap-2 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <dt className="text-[var(--color-green)]">Trạng thái</dt>
                <dd className="font-semibold">
                  {BOOKING_STATUS_LABELS[createdBooking.status]}
                </dd>
              </div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <dt className="text-[var(--color-green)]">Khung ngày</dt>
                <dd className="text-right font-medium">
                  {formatDayRange(createdBooking.startDate, createdBooking.endDate)} (
                  {createdBooking.days} ngày)
                </dd>
              </div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <dt className="text-[var(--color-green)]">Tổng tiền thuê (snapshot)</dt>
                <dd className="font-semibold tabular-nums">
                  {formatVnd(createdBooking.totalVnd)}
                </dd>
              </div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <dt className="text-[var(--color-green)]">Tiền cọc tạm giữ</dt>
                <dd className="font-semibold tabular-nums">
                  {formatVnd(createdBooking.depositVnd)}
                </dd>
              </div>
              {createdBooking.voucherDiscountVnd > 0 && (
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <dt className="text-[var(--color-green)]">
                    Voucher {createdBooking.appliedVoucherCode}
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    -{formatVnd(createdBooking.voucherDiscountVnd)}
                  </dd>
                </div>
              )}
            </dl>
            <div className="flex flex-col gap-2 border-t border-[#ccdbd1] pt-4 sm:flex-row">
              <Link
                href="/bookings"
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-brand-hover)]"
              >
                Xem đơn thuê của tôi
              </Link>
              <button
                type="button"
                onClick={() => setCreatedBooking(null)}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[#ccdbd1] bg-white px-4 py-2 text-xs font-semibold text-[var(--color-navy)] transition-colors hover:bg-slate-50"
              >
                Đặt khung ngày khác
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            {availabilityWindows.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-[var(--color-navy)]">
                  Chọn nhanh khung ngày rảnh
                </span>
                <div className="flex flex-wrap gap-2">
                  {availabilityWindows.slice(0, 3).map((slot) => (
                    <button
                      key={`${slot.from}-${slot.to}`}
                      type="button"
                      onClick={() => {
                        setStartDate(slot.from);
                        setEndDate(slot.to);
                        setError(null);
                      }}
                      className="min-h-9 rounded-lg border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-xs font-medium text-[var(--color-navy)] transition-colors hover:bg-slate-50"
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
              <div className="rounded-lg bg-[var(--color-bg-base)] p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="text-[var(--color-text-muted)]">
                    Ước tính tiền thuê ({previewPricing.days} ngày)
                  </span>
                  <span className="font-semibold text-[var(--color-navy)] tabular-nums">
                    {formatVnd(previewPricing.totalVnd)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
                  <span className="text-[var(--color-text-muted)]">
                    Cọc dự kiến ({previewPricing.depositPercent}%)
                  </span>
                  <span className="font-semibold text-[var(--color-navy)] tabular-nums">
                    {formatVnd(previewPricing.depositVnd)}
                  </span>
                </div>
                <p className="mt-3 border-t border-[var(--color-border-subtle)] pt-3 leading-5 text-[var(--color-text-muted)]">
                  Số tiền chính thức được máy chủ tính và chốt snapshot khi gửi yêu cầu.
                  Nếu bạn có voucher, máy chủ tự áp dụng một voucher đủ điều kiện cho lượt này.
                </p>
              </div>
            )}

            {pickupPoints.length > 0 ? (
              <Select
                label="Điểm nhận đồ công khai"
                name="pickupPointId"
                value={pickupPointId}
                onChange={(event) => {
                  setPickupPointId(event.target.value);
                  setError(null);
                }}
                required
                fullWidth
              >
                {pickupPoints.map((point) => (
                  <option key={point.id} value={point.id}>
                    {point.name} — {point.publicAddress} ({point.area})
                  </option>
                ))}
              </Select>
            ) : (
              <p role="alert" className="text-xs font-medium text-amber-800">
                Chủ thiết bị chưa chọn điểm nhận đồ công khai nên chưa thể đặt thuê.
              </p>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={isSubmitting}
              disabled={!startDate || !endDate || pickupPoints.length === 0 || !pickupPointId}
            >
              Gửi yêu cầu đặt thuê
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
