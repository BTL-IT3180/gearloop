import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, EmptyState } from "@/components/ui";
import { OwnerBookingList } from "@/features/bookings/OwnerBookingList";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { listOwnerBookings } from "@/server/services/booking.service";

export const dynamic = "force-dynamic";

export default async function OwnerRequestsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role !== "OWNER") {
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

  const bookings = await listOwnerBookings(user);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Yêu cầu thuê</h1>
          <p className="text-sm text-slate-600">
            Duyệt hoặc từ chối các yêu cầu đặt thuê thiết bị của bạn (US-007 / US-008).
          </p>
        </div>
        <Link
          href="/my-items"
          className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Thiết bị của tôi
        </Link>
      </div>

      {bookings.length === 0 ? (
        <EmptyState
          title="Chưa có yêu cầu thuê nào"
          description="Khi người thuê gửi yêu cầu đặt thiết bị của bạn, đơn sẽ xuất hiện tại đây để bạn duyệt hoặc từ chối."
          action={
            <Link
              href="/my-items"
              className="inline-flex h-10 items-center justify-center rounded-md bg-emerald-800 px-4 text-sm font-medium text-white hover:bg-emerald-900"
            >
              Xem thiết bị của tôi
            </Link>
          }
        />
      ) : (
        <OwnerBookingList bookings={bookings} />
      )}
    </div>
  );
}
