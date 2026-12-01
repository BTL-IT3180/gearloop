import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { formatDayRange, formatVnd } from "@/features/items/format";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import { listRenterBookings } from "@/server/services/booking.service";

export const dynamic = "force-dynamic";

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

export default async function MyBookingsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role !== "RENTER") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm font-medium text-red-700">
              {errorMessage("ERR-USR-008")}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const bookings = await listRenterBookings(user);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Đơn thuê của tôi</h1>
          <p className="text-sm text-slate-600">
            Theo dõi các yêu cầu đặt thuê, khung ngày đã giữ lịch và tiền cọc tạm giữ.
          </p>
        </div>
        <Link
          href="/items"
          className="inline-flex h-10 items-center justify-center rounded-md bg-[var(--color-brand-primary)] px-4 text-sm font-semibold text-[#192c37] hover:bg-[var(--color-brand-hover)]"
        >
          Tìm thiết bị khác
        </Link>
      </div>

      {bookings.length === 0 ? (
        <EmptyState
          title="Bạn chưa có đơn thuê nào"
          description="Khám phá danh sách thiết bị đang mở và chọn khung ngày phù hợp để gửi yêu cầu đặt thuê."
          action={
            <Link
              href="/items"
              className="inline-flex h-10 items-center justify-center rounded-md bg-[var(--color-brand-primary)] px-4 text-sm font-semibold text-[#192c37] hover:bg-[var(--color-brand-hover)]"
            >
              Khám phá thiết bị
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {bookings.map((booking) => (
            <Card key={booking.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>
                      <Link href={`/items/${booking.itemId}`} className="hover:underline">
                        {booking.itemTitle}
                      </Link>
                    </CardTitle>
                    <p className="mt-1 text-xs text-slate-500">
                      Đơn #{booking.id} · {booking.categoryName} · Chủ thiết bị: {booking.ownerName}
                    </p>
                  </div>
                  <Badge variant={statusVariant(booking.status)}>
                    {BOOKING_STATUS_LABELS[booking.status]}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-xs text-slate-600">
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
                  Đã ghi sổ HOLD:{" "}
                  <strong className="block text-sm text-slate-900">
                    {formatVnd(booking.heldDepositVnd)}
                  </strong>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
