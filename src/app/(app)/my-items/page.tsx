import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, EmptyState } from "@/components/ui";
import { OwnerItemCard } from "@/features/items/OwnerItemCard";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { getTodayUtcDateString } from "@/lib/validation/item";
import {
  listActivePickupPoints,
  listOwnerItems,
} from "@/server/services/item.service";

export const dynamic = "force-dynamic";

const primaryLinkClass =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-5 py-2 text-sm font-semibold text-[var(--color-text-main)] transition-colors hover:bg-[var(--color-brand-hover)]";

export default async function MyItemsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role !== "OWNER") {
    return (
      <div className="page-width py-6 md:py-10">
        <Card className="mx-auto max-w-3xl">
          <CardContent className="space-y-3 py-8">
            <h1 className="text-xl font-semibold text-[var(--color-text-main)]">Thiết bị của tôi</h1>
            <p role="alert" className="text-sm font-medium text-red-700">
              {errorMessage("ERR-USR-008")}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [items, pickupPoints] = await Promise.all([
    listOwnerItems(user),
    listActivePickupPoints(),
  ]);
  const todayUtc = getTodayUtcDateString();

  return (
    <div className="page-width py-6 md:py-10">
      <div className="mx-auto max-w-4xl space-y-4 md:space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--color-text-main)]">
            Thiết bị của tôi
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">
            Quản lý các tin cho thuê bạn đã đăng lên GearLoop.
          </p>
        </div>
        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/my-items/utilization"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--color-border-control)] bg-white px-4 py-2 text-sm font-semibold text-[var(--color-text-main)] transition-colors hover:bg-slate-50"
            >
              Thống kê sử dụng
            </Link>
            <Link href="/items/new" className={primaryLinkClass}>
              Đăng tin mới
            </Link>
          </div>
        )}
      </header>

      {items.length === 0 ? (
        <EmptyState
          title="Bạn chưa có thiết bị nào"
          description="Đăng thiết bị đầu tiên kèm giá thuê, mức cọc và khung ngày rảnh để bắt đầu cho thuê."
          action={
            <Link href="/items/new" className={primaryLinkClass}>
              Đăng tin mới
            </Link>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {items.map((item) => {
            const basePrice = item.rateTiers[0]?.pricePerDayVnd ?? 0;
            const depositPercent = item.depositPolicy?.percent ?? 0;
            let freeCount = 0;
            let blockedCount = 0;
            let bookedCount = 0;
            for (const day of item.calendarDays) {
              if (day.kind === "FREE") freeCount += 1;
              else if (day.kind === "BLOCKED") blockedCount += 1;
              else if (day.kind === "BOOKED") bookedCount += 1;
            }

            return (
              <OwnerItemCard
                key={item.id}
                todayUtc={todayUtc}
                pickupPoints={pickupPoints}
                item={{
                  id: item.id,
                  title: item.title,
                  description: item.description,
                  condition: item.condition,
                  status: item.status,
                  categoryName: item.category.name,
                  replacementValueVnd: item.replacementValueVnd,
                  depositPercent,
                  basePrice,
                  photos: item.photos,
                  rateTiers: item.rateTiers,
                  pickupPointIds: item.pickupPoints.map((point) => point.pickupPointId),
                  calendarSummary: {
                    total: item._count.calendarDays,
                    free: freeCount,
                    blocked: blockedCount,
                    booked: bookedCount,
                  },
                }}
              />
            );
          })}
        </div>
      )}
    </div>
    </div>
  );
}
