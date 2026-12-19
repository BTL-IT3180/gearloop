import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from "@/components/ui";
import { formatVnd } from "@/features/items/format";
import { OwnerItemEditPanel } from "@/features/items/OwnerItemEditPanel";
import { OwnerItemVisibilityControls } from "@/features/items/OwnerItemVisibilityControls";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { getTodayUtcDateString } from "@/lib/validation/item";
import { listOwnerItems } from "@/server/services/item.service";

export const dynamic = "force-dynamic";

const statusLabel = {
  ACTIVE: { label: "Đang mở", variant: "success" },
  ARCHIVED: { label: "Đã lưu trữ", variant: "default" },
  SUSPENDED: { label: "Tạm khóa", variant: "danger" },
} as const;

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

  const items = await listOwnerItems(user);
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
            const status = statusLabel[item.status];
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
              <article key={item.id} className="min-w-0">
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <CardTitle className="min-w-0 break-words leading-snug">{item.title}</CardTitle>
                      <Badge role="status" variant={status.variant} className="shrink-0">
                        {status.label}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)]">{item.category.name}</p>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm text-[var(--color-text-main)]">
                    {item.condition && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--color-text-main)]">
                        <span className="font-semibold">Tình trạng:</span> {item.condition}
                      </p>
                    )}
                    {item.description && (
                      <p className="line-clamp-2 leading-relaxed text-[var(--color-text-muted)]">
                        {item.description}
                      </p>
                    )}
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-[var(--color-border-subtle)] pt-4 text-xs">
                      <div className="min-w-0">
                        <dt className="text-[var(--color-text-muted)]">Giá thuê/ngày</dt>
                        <dd className="mt-1 font-semibold tabular-nums text-[var(--color-text-main)]">
                          {formatVnd(basePrice)}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[var(--color-text-muted)]">Mức cọc</dt>
                        <dd className="mt-1 font-semibold tabular-nums text-[var(--color-text-main)]">
                          {depositPercent}%
                          <span className="mt-0.5 block font-normal text-[var(--color-text-muted)]">
                            Giá trị thay thế: {formatVnd(item.replacementValueVnd)}
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--color-text-muted)]">Số ảnh</dt>
                        <dd className="mt-1 font-semibold tabular-nums text-[var(--color-text-main)]">
                          {item.photos.length}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--color-text-muted)]">Lịch đã tạo</dt>
                        <dd className="mt-1 font-semibold tabular-nums text-[var(--color-text-main)]">
                          <span>{item._count.calendarDays} ngày</span>
                          <span className="mt-0.5 block font-normal text-[var(--color-text-muted)]">
                            {freeCount} rảnh · {blockedCount} bảo trì · {bookedCount} đã đặt
                          </span>
                        </dd>
                      </div>
                    </dl>
                    {item.status !== "SUSPENDED" && (
                      <div className="space-y-3">
                        <OwnerItemEditPanel
                          todayUtc={todayUtc}
                          item={{
                            id: item.id,
                            title: item.title,
                            description: item.description,
                            condition: item.condition,
                            replacementValueVnd: item.replacementValueVnd,
                            depositPercent,
                            photos: item.photos,
                            rateTiers: item.rateTiers,
                          }}
                        />
                        <OwnerItemVisibilityControls itemId={item.id} status={item.status} />
                      </div>
                    )}
                  </CardContent>
                </Card>
              </article>
            );
          })}
        </div>
      )}
    </div>
    </div>
  );
}
