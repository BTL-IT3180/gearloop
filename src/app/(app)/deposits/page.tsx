import type { LedgerEntryType } from "@prisma/client";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, EmptyState } from "@/components/ui";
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

const formatTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function formatVnd(amount: number) {
  return `${amount.toLocaleString("vi-VN")} ₫`;
}

export default async function DepositsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "OWNER" && user.role !== "RENTER") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Card>
          <CardContent className="py-8 text-center text-sm text-red-700">
            {errorMessage("ERR-USR-008")}
          </CardContent>
        </Card>
      </div>
    );
  }

  const bookings = await listUserDepositHistory(user);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-900">Tiền cọc</h1>
      {bookings.length === 0 ? (
        <EmptyState
          title="Chưa có lượt thuê"
          description="Số dư cọc và lịch sử sẽ hiện ở đây khi có lượt thuê."
        />
      ) : (
        bookings.map(({ bookingId, itemTitle, balanceVnd, entries }) => (
          <Card key={bookingId}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>{itemTitle}</CardTitle>
                  <p className="text-sm text-slate-600">Lượt thuê #{bookingId}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600">Cọc còn giữ</p>
                  <p className="text-lg font-semibold tabular-nums text-slate-900">
                    {formatVnd(balanceVnd)}
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {entries.length === 0 ? (
                <p className="text-sm text-slate-600">Chưa có giao dịch cọc.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table
                    aria-label={`Lịch sử cọc của lượt thuê #${bookingId}`}
                    className="w-full min-w-80 text-sm"
                  >
                    <thead className="border-b border-slate-200 text-left text-slate-600">
                      <tr>
                        <th scope="col" className="py-2 pr-4 font-medium">Giao dịch</th>
                        <th scope="col" className="py-2 pr-4 font-medium">Thời điểm</th>
                        <th scope="col" className="py-2 text-right font-medium">Số tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {entries.map(({ id, type, amountVnd, createdAt }) => (
                        <tr key={id}>
                          <td className="py-3 pr-4 font-medium text-slate-900">{labels[type]}</td>
                          <td className="whitespace-nowrap py-3 pr-4 text-slate-600">
                            <time dateTime={createdAt.toISOString()}>{formatTime.format(createdAt)}</time>
                          </td>
                          <td className="whitespace-nowrap py-3 text-right tabular-nums text-slate-900">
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
