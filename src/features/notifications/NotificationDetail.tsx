import type { Role } from "@prisma/client";
import { ButtonLink, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { bookingListAnchor } from "@/lib/booking-anchors";
import { formatDateTime, formatDayRange, formatVnd } from "@/lib/format";
import { notificationKind } from "@/lib/notification-events";
import type { NotificationView } from "@/lib/notifications";
import { countInclusiveDays } from "@/lib/validation/booking";

type Booking = NonNullable<NotificationView["bookingSummary"]>;

const eventTitles = {
  request: "Bạn nhận được yêu cầu thuê",
  approved: "Chủ thiết bị đã duyệt đơn thuê",
  rejected: "Chủ thiết bị đã từ chối đơn thuê",
  renterCancelled: "Người thuê đã hủy đơn thuê",
  ownerCancelled: "Chủ thiết bị đã hủy đơn thuê",
  pickup: "Người thuê đã nhận thiết bị",
  returned: "Chủ thiết bị đã xác nhận trả đồ",
  refunded: "Đã hoàn lại tiền cọc",
  claimOpened: "Có khiếu nại về hư hỏng thiết bị",
  claimResolved: "Khiếu nại đã được phân xử",
  locked: "Tài khoản của bạn đã bị tạm khóa",
  suspended: "Quản trị viên đã tạm ẩn tin đăng",
  matched: "Thiết bị khớp với tìm kiếm đã lưu",
};

function depositNote({ status, depositVnd }: Booking): string {
  if (depositVnd === 0) return "Đơn thuê này không yêu cầu đặt cọc.";

  switch (status) {
    case "REQUESTED":
      return "Nếu đơn thuê bị từ chối hoặc bị hủy, người thuê sẽ nhận lại toàn bộ số tiền đã đặt cọc.";
    case "DEPOSIT_HELD":
      return "GearLoop đang giữ tiền cọc. Nếu đơn thuê bị từ chối hoặc bị hủy, GearLoop sẽ hoàn lại tiền cọc đầy đủ cho người thuê.";
    case "APPROVED":
    case "PICKED_UP":
    case "RETURN_PENDING":
    case "RETURNED":
      return "GearLoop đang giữ tiền cọc. Nếu không có khiếu nại, GearLoop sẽ tự động hoàn lại tiền cọc khi hết hạn khiếu nại, tính từ lúc chủ thiết bị xác nhận trả đồ.";
    case "DISPUTED":
      return "GearLoop vẫn giữ tiền cọc trong khi chờ phân xử. Số tiền người thuê nhận lại phụ thuộc vào kết quả khiếu nại.";
    case "RESOLVED":
      return "Tiền cọc đã được xử lý theo kết quả phân xử. Người thuê nhận lại phần còn lại sau khi trừ tiền bồi thường, nếu có.";
    case "CANCELLED":
      return "GearLoop đã hoàn lại toàn bộ tiền cọc cho người thuê khi đơn thuê bị hủy.";
    case "CLOSED":
      return "GearLoop đã tự động hoàn lại tiền cọc cho người thuê khi hết hạn khiếu nại sau khi trả đồ.";
  }
}

function nextStep(item: NotificationView, kind: keyof typeof eventTitles, role: Role) {
  if (kind === "matched") {
    return item.itemSummary?.status === "ACTIVE"
      ? { href: item.href, label: "Xem thiết bị" }
      : { href: "/items", label: "Tìm thiết bị khác" };
  }
  if (kind === "suspended") return { href: "/my-items", label: "Xem thiết bị của tôi" };
  if (kind === "locked") return { href: "/", label: "Về trang chủ" };
  if ((kind === "claimOpened" || kind === "claimResolved") && !item.href.startsWith("/notifications?")) {
    return { href: item.href, label: "Xem khiếu nại" };
  }
  if (role === "ADMIN") return { href: "/disputes", label: "Xem danh sách khiếu nại" };

  const owner = role === "OWNER";
  const list = owner ? "/requests" : "/bookings";
  const booking = item.bookingSummary;
  if (!booking) {
    return { href: list, label: owner ? "Xem yêu cầu thuê" : "Xem đơn thuê của tôi" };
  }

  const handover = `/bookings/${booking.id}/handover`;
  switch (booking.status) {
    case "REQUESTED":
    case "DEPOSIT_HELD":
      if (kind === "request" && !item.isActionable) {
        return { href: list, label: owner ? "Xem yêu cầu thuê" : "Xem đơn thuê của tôi" };
      }
      return {
        href: `${list}#${bookingListAnchor(booking.id)}`,
        label: owner ? "Xem xét yêu cầu thuê" : `Xem đơn thuê #${booking.id}`,
      };
    case "CANCELLED":
      return {
        href: `${list}#${bookingListAnchor(booking.id)}`,
        label: `Xem đơn thuê #${booking.id}`,
      };
    case "APPROVED":
      return { href: handover, label: owner ? "Xem mã giao nhận" : "Xác nhận nhận đồ" };
    case "PICKED_UP":
      return { href: handover, label: owner ? "Xác nhận trả đồ" : "Xem biên bản giao nhận" };
    case "RETURN_PENDING":
    case "RETURNED":
      return { href: handover, label: "Xem biên bản giao nhận" };
    case "DISPUTED":
      return { href: handover, label: "Xem khiếu nại" };
    case "RESOLVED":
    case "CLOSED":
      return {
        href: `${handover}#danh-gia`,
        label: owner ? "Đánh giá người thuê" : "Đánh giá chủ thiết bị",
      };
  }
}

function BookingDetails({ booking }: { readonly booking: Booking }) {
  const { startDate, endDate } = booking;
  return (
    <dl className="space-y-2 tabular-nums [&_dt]:text-[var(--color-text-muted)] [&_dd]:font-medium">
      <div>
        <dt>Thiết bị</dt>
        <dd>{booking.itemTitle}</dd>
      </div>
      <div>
        <dt>Trạng thái hiện tại của đơn thuê #{booking.id}</dt>
        <dd>{booking.statusLabel}</dd>
      </div>
      <div>
        <dt>Người thuê</dt>
        <dd>{booking.renterName}</dd>
      </div>
      <div>
        <dt>Thời gian thuê</dt>
        <dd>
          {formatDayRange(startDate, endDate)} · {countInclusiveDays(startDate, endDate)} ngày
        </dd>
      </div>
      <div>
        <dt>Tổng tiền thuê</dt>
        <dd>{formatVnd(booking.totalVnd)}</dd>
      </div>
      <div>
        <dt>Tiền cọc</dt>
        <dd>
          {formatVnd(booking.depositVnd)}
          <p className="mt-1 font-normal">{depositNote(booking)}</p>
        </dd>
      </div>
    </dl>
  );
}

export function NotificationDetail({ item, userRole }: {
  readonly item: NotificationView;
  readonly userRole: Role;
}) {
  const kind = notificationKind(item.code);
  const step = nextStep(item, kind, userRole);
  const booking = item.bookingSummary;
  const pending = booking?.status === "REQUESTED" || booking?.status === "DEPOSIT_HELD";

  return (
    <>
      <CardHeader>
        <CardTitle as="h2">{eventTitles[kind]}</CardTitle>
        <time dateTime={item.createdAt} className="text-xs tabular-nums text-[var(--color-text-muted)]">
          {formatDateTime(item.createdAt)}
        </time>
      </CardHeader>
      <CardContent className="space-y-4 text-sm leading-5 [overflow-wrap:anywhere]">
        {booking ? (
          <>
            <BookingDetails booking={booking} />
            {(kind === "claimResolved" || kind === "ownerCancelled") && <p>{item.message}</p>}
            {kind === "request" && !item.isActionable && (
              <p className="text-[var(--color-status-warning)]">
                {pending
                  ? "Bạn không còn quyền xử lý yêu cầu thuê này."
                  : "Yêu cầu thuê này không còn ở trạng thái chờ duyệt nên không mở thao tác duyệt/từ chối."}
              </p>
            )}
          </>
        ) : (
          <p>{item.message}</p>
        )}
        <ButtonLink href={step.href} variant="secondary" native={step.href.includes("#")}>
          {step.label}
        </ButtonLink>
      </CardContent>
    </>
  );
}
