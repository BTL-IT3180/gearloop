import type { LedgerEntryType } from "@prisma/client";
import { redirect } from "next/navigation";
import {
  Card,
  ButtonLink,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { describeDepositMovement } from "@/features/deposits/presentation";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { formatDateTime, formatVnd } from "@/lib/format";
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import { listUserDepositHistory } from "@/server/services/deposit-history.service";

export const dynamic = "force-dynamic";

const labels: Record<LedgerEntryType, string> = {
  DEPOSIT_HELD: "Giữ cọc",
  RELEASE: "Hoàn lại tiền cọc",
  DEDUCT: "Khấu trừ",
  VOID: "Hủy giữ cọc",
};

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
          as="h2"
          title="Chưa có đơn thuê"
          description="Số dư cọc và lịch sử sẽ hiện ở đây khi có đơn thuê."
          action={
            user.role === "OWNER"
              ? <ButtonLink href="/requests" variant="outline">Xem yêu cầu thuê</ButtonLink>
              : <ButtonLink href="/items" variant="outline">Xem tin cho thuê</ButtonLink>
          }
        />
      ) : (
        bookings.map(({ bookingId, itemTitle, status, balanceVnd, entries }) => (
          <Card key={bookingId}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle as="h2">{itemTitle}</CardTitle>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    Đơn thuê #{bookingId} · {BOOKING_STATUS_LABELS[status]}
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
                <EmptyState
                  title="Chưa có giao dịch cọc"
                  description="Các khoản giữ, trừ và hoàn lại tiền cọc sẽ xuất hiện ở đây khi phát sinh."
                  as="h3"
                  action={<ButtonLink href={user.role === "OWNER" ? "/requests" : "/bookings"} variant="outline">Xem đơn thuê</ButtonLink>}
                />
              ) : (
                <Table
                  aria-label={`Lịch sử cọc của đơn thuê #${bookingId}`}
                  className="min-w-0"
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Giao dịch</TableHead>
                      <TableHead scope="col" className="hidden sm:table-cell">Thời điểm</TableHead>
                      <TableHead scope="col" className="text-right">Thay đổi cọc</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entries.map(({ id, type, amountVnd, reason, createdAt }) => {
                      const movement = describeDepositMovement({ type, amountVnd });
                      return (
                        <TableRow key={id}>
                          <TableCell className="text-[var(--color-text-main)]">
                            <p className="font-medium">{labels[type]}</p>
                            <p className="mt-1 break-words text-[var(--color-text-muted)]">{reason}</p>
                            <time
                              className="mt-1 block text-xs text-[var(--color-text-muted)] sm:hidden"
                              dateTime={createdAt.toISOString()}
                            >
                              {formatDateTime(createdAt)}
                            </time>
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap text-[var(--color-text-muted)] sm:table-cell">
                            <time dateTime={createdAt.toISOString()}>{formatDateTime(createdAt)}</time>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums text-[var(--color-text-main)]">
                            <span className={movement.direction === "in"
                              ? "font-medium text-[var(--color-status-success)]"
                              : "font-medium text-[var(--color-status-error)]"}>
                              <span className="sr-only">{movement.label}: </span>
                              {movement.amount}
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
