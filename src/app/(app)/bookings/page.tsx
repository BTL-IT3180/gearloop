import { redirect } from "next/navigation";
import { ButtonLink, Card, CardContent, EmptyState } from "@/components/ui";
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
      <div className="page-width max-w-xl py-8 sm:py-10">
        <Card>
          <CardContent className="py-6">
            <p role="alert" className="text-sm font-medium text-red-700">
              {errorMessage("ERR-USR-008")}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const bookings = await listRenterBookings(user);

  return (
    <div className="page-width max-w-3xl space-y-6 py-8 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-xl">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-navy)]">
            Đơn thuê của tôi
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
            Theo dõi các yêu cầu đặt thuê, khung ngày đã giữ lịch, tiền cọc tạm giữ và hủy trước khi nhận đồ.
          </p>
        </div>
        <ButtonLink href="/items" variant="primary" className="w-full shrink-0 sm:w-auto">
          Tìm thiết bị khác
        </ButtonLink>
      </div>

      {bookings.length === 0 ? (
        <EmptyState
          as="h2"
          title="Bạn chưa có đơn thuê nào"
          description="Khám phá danh sách thiết bị đang mở và chọn khung ngày phù hợp để gửi yêu cầu đặt thuê."
          action={
            <ButtonLink href="/items" variant="primary">
              Khám phá thiết bị
            </ButtonLink>
          }
        />
      ) : (
        <RenterBookingList bookings={bookings} />
      )}
    </div>
  );
}
