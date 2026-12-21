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

  const bookings = await listOwnerBookings(user);

  return (
    <div className="page-width max-w-3xl space-y-6 py-8 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-xl">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-navy)]">
            Yêu cầu thuê
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
            Duyệt hoặc từ chối các yêu cầu đặt thuê thiết bị của bạn (US-007 / US-008).
          </p>
        </div>
        <Link
          href="/my-items"
          className="inline-flex min-h-10 w-full shrink-0 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] bg-white px-4 py-2 text-sm font-semibold text-[var(--color-navy)] transition-colors hover:bg-slate-50 sm:w-auto"
        >
          Tin cho thuê của tôi
        </Link>
      </div>

      {bookings.length === 0 ? (
        <EmptyState
          title="Chưa có yêu cầu thuê nào"
          description="Khi người thuê gửi yêu cầu đặt thiết bị của bạn, đơn sẽ xuất hiện tại đây để bạn duyệt hoặc từ chối."
          action={
            <Link
              href="/my-items"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-brand-hover)]"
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
