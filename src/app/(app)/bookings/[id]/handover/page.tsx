import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  Badge,
  ButtonLink,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { ConditionReportForm } from "@/features/bookings/ConditionReportForm";
import { ConditionReportView } from "@/features/bookings/ConditionReportView";
import { CopyOtcButton } from "@/features/bookings/CopyOtcButton";
import { OpenClaimForm } from "@/features/disputes/OpenClaimForm";
import { BookingReviewForm } from "@/features/reviews/BookingReviewForm";
import { formatDateTime as formatIsoVn, formatDayRange, formatVnd } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import { AppError } from "@/server/errors";
import { getBookingHandoverDetail } from "@/server/services/condition-report.service";
import {
  getBookingReviewStatus,
  type BookingReviewStatusView,
} from "@/server/services/review.service";

export const dynamic = "force-dynamic";

function statusVariant(
  status: string,
): "success" | "warning" | "danger" | "info" | "default" {
  switch (status) {
    case "APPROVED":
    case "CLOSED":
    case "RESOLVED":
      return "success";
    case "REQUESTED":
    case "DEPOSIT_HELD":
    case "RETURN_PENDING":
      return "warning";
    case "PICKED_UP":
    case "RETURNED":
      return "info";
    case "CANCELLED":
    case "DISPUTED":
      return "danger";
    default:
      return "default";
  }
}

export default async function BookingHandoverPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { id } = await params;

  let detail;
  try {
    detail = await getBookingHandoverDetail(user, id);
  } catch (error) {
    if (error instanceof AppError) {
      if (error.code === "ERR-USR-008" || error.code === "ERR-USR-011") {
        return (
          <div className="page-width max-w-xl py-8 sm:py-10">
            <Card>
              <CardContent className="py-6">
                <p role="alert" className="text-sm font-medium text-red-700">
                  {error.message}
                </p>
              </CardContent>
            </Card>
          </div>
        );
      }
      if (error.code === "ERR-USR-004" || error.code === "ERR-USR-005") {
        notFound();
      }
    }
    throw error;
  }

  const {
    booking,
    checklistTemplate,
    pickupReport,
    returnReport,
    handoverOtc,
    claim,
  } = detail;

  let reviewStatus: BookingReviewStatusView | null = null;
  const isBookingParticipant =
    (user.role === "OWNER" || user.role === "RENTER") &&
    (user.id === booking.renterId || user.id === booking.ownerId);
  if (isBookingParticipant) {
    try {
      reviewStatus = await getBookingReviewStatus(user, booking.id);
    } catch (error) {
      if (!(error instanceof AppError)) {
        throw error;
      }
    }
  }
  const counterpartyId =
    user.id === booking.renterId ? booking.ownerId : booking.renterId;
  const counterpartyRoleLabel =
    user.id === booking.renterId ? "Chủ thiết bị" : "Người thuê";
  const counterpartyName =
    user.id === booking.renterId ? booking.ownerName : booking.renterName;
  const backHref =
    user.role === "OWNER"
      ? "/requests"
      : user.role === "ADMIN"
        ? "/disputes"
        : "/bookings";
  const backLabel =
    user.role === "OWNER"
      ? "Quay lại yêu cầu thuê"
      : user.role === "ADMIN"
        ? "Quay lại hàng đợi khiếu nại"
        : "Quay lại đơn thuê của tôi";

  return (
    <div className="page-width max-w-4xl space-y-6 py-8 sm:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href={backHref}
            className="inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-[var(--color-text-main)] hover:text-[var(--color-brand-hover)]"
          >
            <Icon name="arrow" size={16} className="rotate-180" />
            {backLabel}
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--color-navy)]">
            Biên bản giao nhận · Đơn #{booking.id}
          </h1>
          <p className="mt-1 text-sm leading-6 text-[var(--color-text-muted)]">
            {booking.itemTitle} · {booking.categoryName}
          </p>
        </div>

        <Badge
          variant={statusVariant(booking.status)}
          className="w-fit shrink-0"
        >
          {BOOKING_STATUS_LABELS[booking.status]}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Thông tin đơn thuê</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[var(--color-text-muted)]">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              Khung ngày thuê
              <strong className="mt-1 block text-[var(--color-navy)]">
                {formatDayRange(booking.startDate, booking.endDate)}
              </strong>
              <span className="text-xs">({booking.days} ngày)</span>
            </div>
            <div>
              Điểm nhận đồ công khai
              {booking.pickupPoint ? (
                <>
                  <strong className="mt-1 block text-[var(--color-navy)]">
                    {booking.pickupPoint.name}
                  </strong>
                  <span className="text-xs">
                    {booking.pickupPoint.address} · {booking.pickupPoint.area}
                  </span>
                </>
              ) : (
                <strong className="mt-1 block text-[var(--color-navy)]">
                  Chưa ghi nhận điểm nhận đồ (đơn thuê trước v2)
                </strong>
              )}
            </div>
            <div>
              Người thuê
              <strong className="mt-1 block text-[var(--color-navy)]">
                <Link
                  href={`/users/${booking.renterId}`}
                  className="underline decoration-[var(--color-border-subtle)] underline-offset-4 hover:text-[var(--color-green)]"
                >
                  {booking.renterName}
                </Link>
              </strong>
            </div>
            <div>
              Chủ thiết bị
              <strong className="mt-1 block text-[var(--color-navy)]">
                <Link
                  href={`/users/${booking.ownerId}`}
                  className="underline decoration-[var(--color-border-subtle)] underline-offset-4 hover:text-[var(--color-green)]"
                >
                  {booking.ownerName}
                </Link>
              </strong>
            </div>
            <div>
              Cọc ban đầu
              <strong className="mt-1 block text-[var(--color-navy)] tabular-nums">
                {formatVnd(booking.depositVnd)}
              </strong>
            </div>
          </div>

          {booking.returnedAt && booking.status === "RETURNED" && !claim && (
            <div className="rounded-lg border border-[var(--color-status-success-border)] bg-[var(--color-status-success-surface)] px-4 py-3 text-xs leading-5 text-[var(--color-green)]">
              Đã xác nhận trả đồ lúc{" "}
              <strong>{formatIsoVn(booking.returnedAt)}</strong>. Nếu không có
              khiếu nại trong{" "}
              <strong>{booking.claimWindowHours} giờ</strong> (đến{" "}
              <strong>
                {booking.autoReleaseDeadlineAt
                  ? formatIsoVn(booking.autoReleaseDeadlineAt)
                  : "—"}
              </strong>
              ), hệ thống sẽ tự động hoàn lại tiền cọc.
            </div>
          )}

          {claim && (
            <div className="space-y-1" aria-label="Trạng thái khiếu nại">
              <p className="font-semibold">
                Khiếu nại #{claim.id} · {claim.status === "RESOLVED" ? "Đã phân xử" : "Đang chờ phân xử"}
              </p>
              <p>Số tiền yêu cầu {formatVnd(claim.amountRequestedVnd)}</p>
              <p className="whitespace-pre-wrap break-words">
                Lý do mở khiếu nại: {claim.reason}
              </p>
              {claim.amountAwardedVnd !== null && (
                <p>Trừ cọc {formatVnd(claim.amountAwardedVnd)} · Hoàn lại tiền cọc {formatVnd(booking.depositVnd - claim.amountAwardedVnd)}</p>
              )}
              {claim.resolutionReason && (
                <p className="whitespace-pre-wrap break-words">
                  Lý do phân xử: {claim.resolutionReason}
                </p>
              )}
            </div>
          )}

          {!detail.canSubmitPickup &&
            !detail.canSubmitReturn &&
            !pickupReport &&
            !returnReport && (
              <EmptyState
                as="h4"
                title="Chưa có biên bản giao nhận"
                description={booking.status === "REQUESTED" || booking.status === "DEPOSIT_HELD"
                  ? errorMessage("ERR-USR-016")
                  : "Biên bản sẽ hiện ở đây khi các bên xác nhận bàn giao."}
                action={<ButtonLink href={backHref} variant="outline">Về danh sách đơn thuê</ButtonLink>}
              />
            )}
        </CardContent>
      </Card>

      {(handoverOtc.pickup.counterpartyCode || handoverOtc.return.counterpartyCode) && (
        <Card>
          <CardHeader>
            <CardTitle>Mã xác thực giao nhận (OTC) · Mã bạn cần cung cấp</CardTitle>
            <p className="mt-1 text-xs leading-5 text-[var(--color-text-muted)]">
              Đưa trực tiếp mã 6 ký tự bên dưới cho đối tác tại điểm hẹn. Mỗi mã chỉ dùng một lần để xác nhận đúng giai đoạn giao nhận.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {handoverOtc.pickup.counterpartyCode && (
              <div
                role="region"
                aria-label="Mã xác thực nhận đồ (OTC)"
                className="rounded-lg border border-[var(--color-status-success-border)] bg-[var(--color-status-success-surface)] px-4 py-3 text-xs leading-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[var(--color-navy)]">
                      Mã xác thực nhận đồ (OTC) — đưa cho người thuê nhập
                    </p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tracking-[0.2em] text-[var(--color-navy)]">
                      {handoverOtc.pickup.counterpartyCode}
                    </p>
                  </div>
                  <CopyOtcButton code={handoverOtc.pickup.counterpartyCode} />
                </div>
                <p className="mt-2 text-[var(--color-text-muted)]">
                  Người thuê nhập mã 6 ký tự này cùng biên bản nhận đồ của đơn #{booking.id}. Mã hết hiệu lực ngay sau khi xác nhận.
                </p>
              </div>
            )}

            {handoverOtc.return.counterpartyCode && (
              <div
                role="region"
                aria-label="Mã xác thực trả đồ (OTC)"
                className="rounded-lg border border-[var(--color-status-success-border)] bg-[var(--color-status-success-surface)] px-4 py-3 text-xs leading-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[var(--color-navy)]">
                      Mã xác thực trả đồ (OTC) — đưa cho chủ thiết bị nhập
                    </p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tracking-[0.2em] text-[var(--color-navy)]">
                      {handoverOtc.return.counterpartyCode}
                    </p>
                  </div>
                  <CopyOtcButton code={handoverOtc.return.counterpartyCode} />
                </div>
                <p className="mt-2 text-[var(--color-text-muted)]">
                  Chủ thiết bị nhập mã 6 ký tự này cùng biên bản trả đồ của đơn #{booking.id}. Mã hết hiệu lực ngay sau khi xác nhận.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {detail.canSubmitPickup && (
        <ConditionReportForm
          bookingId={booking.id}
          phase="PICKUP"
          itemTitle={booking.itemTitle}
          checklistTemplate={checklistTemplate}
        />
      )}

      {detail.canSubmitReturn && (
        <ConditionReportForm
          bookingId={booking.id}
          phase="RETURN"
          itemTitle={booking.itemTitle}
          checklistTemplate={checklistTemplate}
        />
      )}

      {(pickupReport || returnReport) && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          {pickupReport && <ConditionReportView report={pickupReport} />}
          {returnReport && <ConditionReportView report={returnReport} />}
        </div>
      )}
      {detail.canOpenClaim && returnReport && (
        <OpenClaimForm
          bookingId={booking.id}
          depositVnd={booking.depositVnd}
          entries={returnReport.entries.filter(({ state }) => state === "NOT_OK")}
        />
      )}

      {reviewStatus && (
        <BookingReviewForm
          bookingId={booking.id}
          itemTitle={booking.itemTitle}
          bookingStatus={booking.status}
          counterpartyId={counterpartyId}
          counterpartyRoleLabel={counterpartyRoleLabel}
          counterpartyName={counterpartyName}
          initialStatus={reviewStatus}
        />
      )}
    </div>
  );
}
