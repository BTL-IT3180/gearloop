import { formatDay, formatDayRange, formatVnd } from "@/lib/format";

type ClaimContextProps = {
  readonly createdAt: Date;
  readonly amountRequestedVnd: number;
  readonly openedBy: { readonly id: number };
  readonly booking: {
    readonly id: number;
    readonly startDate: Date;
    readonly endDate: Date;
    readonly renterId: number;
    readonly item: { readonly ownerId: number };
  };
};

const vietnamDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
});

export function ClaimContext({ createdAt, amountRequestedVnd, openedBy, booking }: ClaimContextProps) {
  const opener = openedBy.id === booking.renterId
    ? "Người thuê"
    : openedBy.id === booking.item.ownerId
      ? "Chủ thiết bị"
      : "Không xác định";

  return (
    <div className="space-y-1 text-sm">
      <p>Đơn thuê #{booking.id} · {formatDayRange(booking.startDate.toISOString().slice(0, 10), booking.endDate.toISOString().slice(0, 10))}</p>
      <p>
        Số tiền yêu cầu <strong>{formatVnd(amountRequestedVnd)}</strong>{" · "}
        Ngày mở <time dateTime={createdAt.toISOString()}>{formatDay(vietnamDay.format(createdAt))}</time>{" · "}
        Người mở: {opener}
      </p>
    </div>
  );
}

export function missingClaimReports(reports: readonly { readonly phase: string }[]) {
  const phases = new Set(reports.map(({ phase }) => phase));
  return [
    ...(!phases.has("PICKUP") ? ["nhận đồ"] : []),
    ...(!phases.has("RETURN") ? ["trả đồ"] : []),
  ];
}
