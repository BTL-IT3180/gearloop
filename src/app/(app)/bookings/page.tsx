import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, EmptyState } from "@/components/ui";
import { RenterBookingList } from "@/features/bookings/RenterBookingList";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { listRenterBookings } from "@/server/services/booking.service";

export const dynamic = "force-dynamic";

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
            Theo dõi các yêu cầu đặt thuê, khung ngày đã giữ lịch, tiền cọc tạm giữ và hủy trước khi nhận đồ.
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
        <RenterBookingList bookings={bookings} />
      )}
    </div>
  );
}
