"use client";

import { type FormEvent, useState, useTransition } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import type { ApiResponse } from "@/lib/api-response";
import { formatDay, formatDayRange } from "@/lib/format";
import type { OwnerUtilizationAnalyticsResult } from "@/server/services/owner-utilization.service";

const itemStatusLabel = {
  ACTIVE: { label: "Đang mở", variant: "success" },
  ARCHIVED: { label: "Đã lưu trữ", variant: "default" },
  SUSPENDED: { label: "Tạm khóa", variant: "danger" },
} as const;

export function OwnerUtilizationTable({
  initialData,
  todayUtc,
}: {
  readonly initialData: OwnerUtilizationAnalyticsResult;
  readonly todayUtc: string;
}) {
  const [data, setData] = useState<OwnerUtilizationAnalyticsResult>(initialData);
  const [from, setFrom] = useState(initialData.range.from);
  const [to, setTo] = useState(initialData.range.to);
  const [limit, setLimit] = useState(String(initialData.pagination.limit));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function fetchPage(targetFrom: string, targetTo: string, targetPage: number, targetLimit: string) {
    setError(null);
    startTransition(async () => {
      try {
        const params = new URLSearchParams({
          from: targetFrom,
          to: targetTo,
          page: String(targetPage),
          limit: targetLimit,
        });
        const response = await fetch(`/api/owner/analytics/utilization?${params.toString()}`);
        const payload = (await response.json()) as ApiResponse<OwnerUtilizationAnalyticsResult>;
        if ("error" in payload) {
          setError(payload.error);
          return;
        }
        if (!response.ok) {
          setError("Không thể tải thống kê mức độ sử dụng. Vui lòng thử lại.");
          return;
        }
        setData(payload.data);
      } catch {
        setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
      }
    });
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    fetchPage(from, to, 1, limit);
  }

  const { pagination, items } = data;
  const canPrev = pagination.page > 1 && !pending;
  const canNext = pagination.page < pagination.totalPages && !pending;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Bộ lọc khoảng ngày</CardTitle>
          <CardDescription>
            Tối đa 90 ngày trong quá khứ tính tới hôm nay ({formatDay(todayUtc)}). Tỷ lệ sử dụng = Ngày đã đặt /
            (Ngày đã đặt + Ngày trống); bỏ qua ngày bảo trì và ngày chưa mở lịch.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleFilterSubmit}
            noValidate
            className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <Input
              label="Từ ngày"
              name="from"
              type="date"
              max={todayUtc}
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                if (error) setError(null);
              }}
              fullWidth
            />
            <Input
              label="Đến ngày"
              name="to"
              type="date"
              max={todayUtc}
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                if (error) setError(null);
              }}
              fullWidth
            />
            <Select
              label="Số món mỗi trang"
              name="limit"
              value={limit}
              onChange={(event) => {
                setLimit(event.target.value);
                if (error) setError(null);
              }}
              fullWidth
            >
              <option value="10">10 món / trang</option>
              <option value="20">20 món / trang</option>
              <option value="50">50 món / trang (tối đa)</option>
            </Select>
            <Button type="submit" isLoading={pending} className="min-h-11 w-full">
              Áp dụng bộ lọc
            </Button>
          </form>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
            >
              {error}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mức độ sử dụng từng thiết bị</CardTitle>
          <CardDescription>
            Khoảng thống kê: {formatDayRange(data.range.from, data.range.to)} · Tổng {pagination.totalItems} thiết bị
            (chỉ hiển thị thiết bị của bạn, không chứa thông tin người thuê).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {items.length === 0 ? (
            <EmptyState
              title="Chưa có thiết bị nào để thống kê"
              description="Đăng thiết bị và mở lịch cho thuê để theo dõi tỷ lệ sử dụng."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Thiết bị</TableHead>
                  <TableHead scope="col">Trạng thái</TableHead>
                  <TableHead scope="col" className="text-right">
                    Ngày đã đặt
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Ngày trống
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Ngày bảo trì
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Tỷ lệ sử dụng
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((row) => {
                  const status = itemStatusLabel[row.status];
                  return (
                    <TableRow key={row.itemId}>
                      <TableCell className="font-medium text-[var(--color-text-main)]">
                        {row.title}
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row.bookedDays}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.freeDays}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.blockedDays}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.utilizationPercent !== null ? (
                          <strong className="font-semibold text-[var(--color-text-main)]">
                            {row.utilizationLabel}
                          </strong>
                        ) : (
                          <div>
                            <strong className="font-semibold text-[var(--color-text-muted)]">
                              Không có dữ liệu
                            </strong>
                            <span className="block text-xs text-[var(--color-text-muted)]">
                              Không có ngày để tính
                            </span>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          {pagination.totalPages > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-4 text-sm text-[var(--color-text-muted)]">
              <span>
                Trang {pagination.page} / {pagination.totalPages} (tối đa 50 món/trang)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!canPrev}
                  onClick={() => fetchPage(data.range.from, data.range.to, pagination.page - 1, limit)}
                >
                  Trang trước
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!canNext}
                  onClick={() => fetchPage(data.range.from, data.range.to, pagination.page + 1, limit)}
                >
                  Trang sau
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
