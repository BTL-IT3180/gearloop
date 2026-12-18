import type { BookingStatus, LedgerEntryType } from "@prisma/client";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, EmptyState } from "@/components/ui";
import { formatVnd } from "@/features/items/format";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { listUserDepositHistory } from "@/server/services/deposit-history.service";

export const dynamic = "force-dynamic";

const labels: Record<LedgerEntryType, string> = {
  DEPOSIT_HELD: "Giữ cọc",
  RELEASE: "Hoàn cọc",
  DEDUCT: "Khấu trừ",
  VOID: "Hủy giữ cọc",
};

const statusLabels: Record<BookingStatus, string> = {
  REQUESTED: "Chờ xử lý",
  DEPOSIT_HELD: "Đã giữ cọc",
  APPROVED: "Đã duyệt",
  PICKED_UP: "Đang thuê",
  RETURN_PENDING: "Chờ xác nhận trả",
  RETURNED: "Đã trả",
  CLOSED: "Đã tất toán",
  DISPUTED: "Đang tranh chấp",
  RESOLVED: "Đã phân xử",
  CANCELLED: "Đã hủy",
};

const formatTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

export default async function DepositsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "OWNER" && user.role !== "RENTER") {
    return (
      <div className="page-width py-10">
        <Card>
          <CardContent className="py-8 text-center text-sm text-[var(--color-status-error)]">
            {errorMessage("ERR-USR-008")}
          </CardContent>
        </Card>
      </div>
    );
  }

  const bookings = await listUserDepositHistory(user);

  return (
    <div className="page-width space-y-6 py-8">
      <h1 className="text-2xl font-bold text-[var(--color-text-main)]">Tiền cọc</h1>
      {bookings.length === 0 ? (
        <EmptyState
          title="Chưa có lượt thuê"
          description="Số dư cọc và lịch sử sẽ hiện ở đây khi có lượt thuê."
        />
      ) : (
        bookings.map(({ bookingId, itemTitle, status, balanceVnd, entries }) => (
          <Card key={bookingId}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>{itemTitle}</CardTitle>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    Lượt thuê #{bookingId} · {statusLabels[status]}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-[var(--color-text-muted)]">Cọc còn giữ</p>
                  <p className="text-lg font-semibold tabular-nums text-[var(--color-text-main)]">
                    {formatVnd(balanceVnd)}
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {entries.length === 0 ? (
                <p className="text-sm text-[var(--color-text-muted)]">Chưa có giao dịch cọc.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table
                    aria-label={`Lịch sử cọc của lượt thuê #${bookingId}`}
                    className="w-full min-w-80 text-sm"
                  >
                    <thead className="border-b border-[var(--color-border-subtle)] text-left text-[var(--color-text-muted)]">
                      <tr>
                        <th scope="col" className="py-2 pr-4 font-medium">Giao dịch</th>
                        <th scope="col" className="py-2 pr-4 font-medium">Thời điểm</th>
                        <th scope="col" className="py-2 text-right font-medium">Số tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border-subtle)]">
                      {entries.map(({ id, type, amountVnd, reason, createdAt }) => (
                        <tr key={id}>
                          <td className="py-3 pr-4 text-[var(--color-text-main)]">
                            <p className="font-medium">{labels[type]}</p>
                            <p className="mt-1 text-[var(--color-text-muted)]">{reason}</p>
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 text-[var(--color-text-muted)]">
                            <time dateTime={createdAt.toISOString()}>{formatTime.format(createdAt)}</time>
                          </td>
                          <td className="whitespace-nowrap py-3 text-right tabular-nums text-[var(--color-text-main)]">
                            {formatVnd(amountVnd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
