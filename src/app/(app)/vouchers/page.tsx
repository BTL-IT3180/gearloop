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
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { formatVnd } from "@/features/items/format";
import { getCurrentUser } from "@/lib/auth";
import { AppError } from "@/server/errors";
import {
  listMyVouchers,
  type VoucherWalletItem,
  type VoucherWalletStatus,
} from "@/server/services/voucher.service";

export const dynamic = "force-dynamic";

const formatTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function getStatusBadge(voucher: VoucherWalletItem): {
  label: string;
  variant: "success" | "warning" | "default";
} {
  const map: Record<
    VoucherWalletStatus,
    { label: string; variant: "success" | "warning" | "default" }
  > = {
    AVAILABLE: { label: "Dùng được", variant: "success" },
    IN_USE: {
      label: voucher.redeemed ? `Đang gắn với #${voucher.redeemed.bookingId}` : "Đang gắn với đơn",
      variant: "warning",
    },
    USED: { label: "Đã sử dụng", variant: "default" },
  };
  return map[voucher.status];
}

export default async function VouchersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "RENTER") {
    return <ForbiddenState />;
  }

  let vouchers: VoucherWalletItem[];
  try {
    vouchers = await listMyVouchers({ id: user.id, role: user.role });
  } catch (err) {
    if (err instanceof AppError) {
      if (err.status === 401) redirect("/login");
      if (err.status === 403) return <ForbiddenState />;
    }
    throw err;
  }

  return (
    <div className="page-width flex flex-col gap-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-[var(--color-navy)]">
            Ví voucher của tôi
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Các phiếu giảm giá bồi thường bạn nhận được và trạng thái sử dụng trên đơn thuê.
          </p>
        </div>
        <Link
          href="/items"
          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] bg-white px-4 py-2 text-sm font-semibold text-[var(--color-navy)] transition-colors hover:bg-slate-50"
        >
          Tìm thiết bị để áp dụng
        </Link>
      </div>

      {vouchers.length === 0 ? (
        <EmptyState
          title="Bạn chưa có voucher."
          description="Voucher bồi thường sẽ hiển thị tại đây khi hệ thống cấp cho tài khoản của bạn."
          action={
            <Link
              href="/items"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--color-navy)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:opacity-95"
            >
              Khám phá thiết bị
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {vouchers.map((voucher) => {
            const badge = getStatusBadge(voucher);
            return (
              <Card key={voucher.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <div>
                    <CardTitle className="font-mono text-lg tracking-wide">
                      {voucher.code}
                    </CardTitle>
                    <p className="mt-1 text-sm font-semibold text-[var(--color-brand-hover)]">
                      Giảm {voucher.discountPercent}% tiền thuê
                    </p>
                  </div>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </CardHeader>
                <CardContent className="flex flex-col gap-2 text-sm text-[var(--color-text-muted)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>Nguồn cấp</span>
                    <span className="font-medium text-[var(--color-text-main)]">
                      Đơn #{voucher.source.bookingId} · {voucher.source.itemTitle}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>Ngày cấp</span>
                    <span className="tabular-nums">{formatTime.format(new Date(voucher.createdAt))}</span>
                  </div>
                  {voucher.redeemed && (
                    <div className="mt-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>Đơn áp dụng</span>
                        <span className="font-semibold text-[var(--color-navy)]">
                          #{voucher.redeemed.bookingId} · {voucher.redeemed.itemTitle}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                        <span>Số tiền đã giảm</span>
                        <span className="font-semibold text-emerald-700 tabular-nums">
                          -{formatVnd(voucher.redeemed.discountVnd)}
                        </span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
