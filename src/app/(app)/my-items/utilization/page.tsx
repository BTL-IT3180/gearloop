import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui";
import { OwnerUtilizationTable } from "@/features/items/OwnerUtilizationTable";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { getTodayUtcDateString } from "@/lib/validation/item";
import { getOwnerUtilizationAnalytics } from "@/server/services/owner-utilization.service";

const title = "Thống kê mức độ sử dụng thiết bị";

export const metadata: Metadata = { title };
export const dynamic = "force-dynamic";

export default async function OwnerUtilizationPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role !== "OWNER") {
    return (
      <div className="page-width py-6 md:py-10">
        <Card className="mx-auto max-w-3xl">
          <CardContent className="space-y-3 py-8">
            <h1 className="text-xl font-semibold text-[var(--color-text-main)]">
              {title}
            </h1>
            <p role="alert" className="text-sm font-medium text-red-700">
              {errorMessage("ERR-USR-008")}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const todayUtc = getTodayUtcDateString();
  const initialData = await getOwnerUtilizationAnalytics(user, {}, { todayUtc });

  return (
    <div className="page-width py-6 md:py-10">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--color-text-main)]">
              {title}
            </h1>
            <p className="text-sm text-[var(--color-text-muted)]">
              Theo dõi tỷ lệ ngày đã đặt trên tổng số ngày mở cho thuê của từng thiết bị.
            </p>
          </div>
          <Link
            href="/my-items"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--color-border-control)] bg-white px-4 py-2 text-sm font-semibold text-[var(--color-text-main)] transition-colors hover:bg-slate-50"
          >
            Quay lại Tin cho thuê của tôi
          </Link>
        </header>

        <OwnerUtilizationTable initialData={initialData} todayUtc={todayUtc} />
      </div>
    </div>
  );
}
