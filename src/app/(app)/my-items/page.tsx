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
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { listOwnerItems } from "@/server/services/item.service";

export const dynamic = "force-dynamic";

const statusLabel: Record<string, { label: string; variant: "success" | "default" | "danger" }> = {
  ACTIVE: { label: "Đang mở", variant: "success" },
  ARCHIVED: { label: "Đã lưu trữ", variant: "default" },
  SUSPENDED: { label: "Tạm khóa", variant: "danger" },
};

function formatVnd(amount: number): string {
  return `${amount.toLocaleString("vi-VN")} ₫`;
}

export default async function MyItemsPage() {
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

  const items = await listOwnerItems(user);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Thiết bị của tôi</h1>
          <p className="text-sm text-slate-600">
            Quản lý các tin cho thuê bạn đã đăng lên GearLoop.
          </p>
        </div>
        <Link
          href="/items/new"
          className="inline-flex h-10 items-center justify-center rounded-md bg-emerald-800 px-4 text-sm font-medium text-white transition-colors hover:bg-emerald-900"
        >
          + Đăng tin mới
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="Bạn chưa có thiết bị nào"
          description="Đăng thiết bị đầu tiên kèm giá thuê, mức cọc và khung ngày rảnh để bắt đầu cho thuê."
          action={
            <Link
              href="/items/new"
              className="inline-flex h-10 items-center justify-center rounded-md bg-emerald-800 px-4 text-sm font-medium text-white hover:bg-emerald-900"
            >
              + Đăng tin mới
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => {
            const status = statusLabel[item.status] ?? {
              label: item.status,
              variant: "default" as const,
            };
            const basePrice = item.rateTiers[0]?.pricePerDayVnd ?? 0;
            const depositPercent = item.depositPolicy?.percent ?? 0;

            return (
              <Card key={item.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle>{item.title}</CardTitle>
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </div>
                  <p className="text-xs text-slate-500">{item.category.name}</p>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-slate-700">
                  {item.description && (
                    <p className="line-clamp-2 text-slate-600">
                      {item.description}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2 pt-2 text-xs text-slate-600">
                    <div>
                      Giá thuê/ngày:{" "}
                      <strong className="text-slate-900">
                        {formatVnd(basePrice)}
                      </strong>
                    </div>
                    <div>
                      Mức cọc:{" "}
                      <strong className="text-slate-900">
                        {depositPercent}%
                      </strong>{" "}
                      ({formatVnd(item.replacementValueVnd)})
                    </div>
                    <div>
                      Số ảnh:{" "}
                      <strong className="text-slate-900">
                        {item.photos.length}
                      </strong>
                    </div>
                    <div>
                      Lịch đã tạo:{" "}
                      <strong className="text-slate-900">
                        {item._count.calendarDays} ngày
                      </strong>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
