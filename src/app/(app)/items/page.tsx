import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatPercent, formatVnd } from "@/features/items/format";
import { SaveSearchAlertCard } from "@/features/items/SaveSearchAlertCard";
import { listingHref, resolveListingRequest } from "@/features/items/search-state";
import { getCurrentUser } from "@/lib/auth";
import {
  listPublicCategories,
  searchPublicItems,
} from "@/server/services/public-item-service";

// US-004 (E1-F4): danh sách tin công khai, đọc duy nhất, KHÔNG cần đăng nhập.
// Bộ lọc nằm trên query string nên mỗi request đều phải phân giải lại.
export const dynamic = "force-dynamic";

export const metadata = { title: "Tin cho thuê" };

// searchParams của Next trả mảng khi cùng tên lặp lại (?q=a&q=b): chỉ giữ giá trị đầu,
// giá trị không phải chuỗi bị bỏ qua để resolveListingRequest chỉ nhận dữ liệu sạch.
function toFilterValues(
  params: Record<string, string | string[] | undefined> | undefined,
): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params ?? {})) {
    if (Array.isArray(value)) {
      if (typeof value[0] === "string") raw[key] = value[0];
      continue;
    }
    if (typeof value === "string") raw[key] = value;
  }
  return raw;
}

// Danh mục chỉ phục vụ ô lọc: lỗi hệ thống thì rơi về mảng rỗng, trang vẫn render.
async function loadCategories() {
  try {
    return await listPublicCategories();
  } catch {
    return [];
  }
}

// Phân trang là liên kết thật; khi hết trang thì hiển thị dạng tắt, không điều hướng được.
function PaginationLink({
  href,
  disabled,
  children,
}: {
  href: string;
  disabled: boolean;
  children: ReactNode;
}) {
  const className =
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--color-text-main)]";
  if (disabled) {
    return (
      <span className={`${className} opacity-50`} aria-disabled="true">
        {children}
      </span>
    );
  }
  return (
    <Link className={`${className} hover:border-[var(--color-text-muted)] hover:bg-[var(--color-bg-base)]`} href={href}>
      {children}
    </Link>
  );
}

export default async function ItemsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { query, error } = resolveListingRequest(toFilterValues(params));

  const [result, categories, currentUser] = await Promise.all([
    searchPublicItems(query).catch(() => ({
      items: [],
      total: 0,
      page: query.page,
      pageSize: query.pageSize,
    })),
    loadCategories(),
    getCurrentUser().catch(() => null),
  ]);

  // "Hôm nay" đo theo UTC để mốc min của hai ô ngày không lệch múi giờ của máy chủ.
  const todayUtc = new Date().toISOString().slice(0, 10);
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const hasFilters = Boolean(query.q ?? query.categoryId ?? query.from ?? query.to);
  const selectedCategoryName =
    query.categoryId !== undefined
      ? (categories.find((c) => c.id === query.categoryId)?.name ?? null)
      : null;

  const categoryOptions = [
    { label: "Tất cả danh mục", value: "" },
    ...categories.map((category) => ({
      label: category.name,
      value: String(category.id),
    })),
  ];
  const sortOptions = [
    { label: "Mới nhất", value: "newest" },
    { label: "Giá tăng dần", value: "price_asc" },
    { label: "Giá giảm dần", value: "price_desc" },
  ];

  return (
    <section className="page-width py-6 md:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--color-text-main)]">
          Tin cho thuê
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-text-muted)]">
          Khám phá thiết bị còn trống theo danh mục, mức giá và khoảng ngày bạn cần. Mỗi
          tin đều ghi rõ đơn giá theo ngày, khoản cọc và chủ đồ.
        </p>
      </header>

      {error && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <Icon name="info" size={18} className="mt-0.5 shrink-0" />
          <p className="leading-relaxed">{error}</p>
        </div>
      )}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Tìm tin theo nhu cầu</CardTitle>
          <CardDescription>
            Chọn danh mục và khoảng ngày để chỉ xem các tin còn trống.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            method="get"
            action="/items"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <Input
              name="q"
              label="Từ khóa"
              placeholder="Ví dụ: máy ảnh, lều trại"
              defaultValue={query.q ?? ""}
              maxLength={100}
              fullWidth
            />
            <Select
              name="categoryId"
              label="Danh mục"
              defaultValue={String(query.categoryId ?? "")}
              options={categoryOptions}
              fullWidth
            />
            <Input
              name="from"
              type="date"
              label="Từ ngày"
              min={todayUtc}
              defaultValue={query.from}
              helperText="Chỉ xem tin còn trống từ ngày này trở đi."
              fullWidth
            />
            <Input
              name="to"
              type="date"
              label="Đến ngày"
              min={todayUtc}
              defaultValue={query.to}
              helperText="Ngày kết thúc phải sau hoặc bằng ngày bắt đầu."
              fullWidth
            />
            <Select
              name="sort"
              label="Sắp xếp"
              defaultValue={query.sort}
              options={sortOptions}
              fullWidth
            />
            <input type="hidden" name="pageSize" value={query.pageSize} />
            <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center lg:col-span-3 lg:justify-end">
              <Button type="submit" className="w-full sm:w-auto">
                <Icon name="search" size={17} />
                Tìm kiếm
              </Button>
              {hasFilters && (
                /* Bản production (next start): soft navigation <Link href="/items"> từ /items?q=...
                 * bị hủy RSC (net::ERR_ABORTED) và không reset input không kiểm soát; dùng <a>
                 * thuần khớp với <form method="get" action="/items">. */
                // eslint-disable-next-line @next/next/no-html-link-for-pages
                <a
                  className="inline-flex min-h-10 items-center justify-center px-2 text-sm font-semibold text-[var(--color-text-main)] underline decoration-[var(--color-border-subtle)] underline-offset-4 hover:text-amber-800 hover:decoration-amber-700"
                  href="/items"
                >
                  Xóa bộ lọc
                </a>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {currentUser?.role === "RENTER" && (
        <SaveSearchAlertCard
          query={query.q}
          categoryId={query.categoryId}
          categoryName={selectedCategoryName}
          fromDate={query.from}
          toDate={query.to}
          todayUtc={todayUtc}
        />
      )}

      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p
            aria-live="polite"
            className="text-sm font-semibold text-[var(--color-text-main)]"
          >
            Có {result.total} tin cho thuê
          </p>
          {query.q && (
            <p className="wrap-anywhere text-sm text-[var(--color-text-muted)]">
              Từ khóa: <span className="font-medium text-[var(--color-text-main)]">“{query.q}”</span>
            </p>
          )}
        </div>
        <p className="text-xs text-[var(--color-text-muted)]">
          Mỗi trang {result.pageSize} tin
        </p>
      </div>

      {result.items.length > 0 ? (
        <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((item) => (
            <Card key={item.id} className="relative flex h-full min-w-0 flex-col overflow-hidden">
              <div className="relative aspect-[16/10] w-full bg-[var(--color-bg-base)]">
                {item.coverPhotoUrl ? (
                  <Image
                    src={item.coverPhotoUrl}
                    alt={`Ảnh minh họa cho tin ${item.title}`}
                    width={640}
                    height={400}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 420px"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--color-text-muted)]">
                    <Icon name="box" size={26} />
                    <span className="text-xs">Chưa có ảnh</span>
                  </div>
                )}
              </div>
              <CardHeader className="gap-2">
                <Badge variant="info" className="w-fit">{item.category.name}</Badge>
                <CardTitle as="h2" className="text-base leading-snug">
                  <Link
                    href={`/items/${item.id}`}
                    className="wrap-anywhere after:absolute after:inset-0 hover:underline"
                  >
                    {item.title}
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-1.5">
                <p className="text-lg font-semibold tabular-nums text-[var(--color-text-main)]">
                  {formatVnd(item.dailyPriceVnd)}
                  <span className="ml-1 text-xs font-normal text-[var(--color-text-muted)]">
                    Đơn giá/ngày
                  </span>
                </p>
                {item.depositPercent !== null && (
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {formatPercent(item.depositPercent)} cọc
                  </p>
                )}
              </CardContent>
              <CardFooter className="mt-auto">
                <p className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
                  <Icon name="user" size={14} className="shrink-0" />
                  <span className="wrap-anywhere">Chủ đồ: {item.ownerName}</span>
                </p>
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : (
        <div className="mt-4">
          <EmptyState
            as="h2"
            title="Chưa có tin nào phù hợp"
            description="Thử đổi từ khóa, chọn danh mục khác hoặc mở rộng khoảng ngày để xem thêm tin cho thuê."
            action={
              // eslint-disable-next-line @next/next/no-html-link-for-pages
              <a
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-5 py-2 text-sm font-semibold text-[var(--color-text-main)] transition-colors hover:bg-[var(--color-brand-hover)]"
                href="/items"
              >
                Xem tất cả tin cho thuê
              </a>
            }
          />
        </div>
      )}

      <nav
        className="mt-6 flex flex-wrap items-center justify-center gap-3"
        aria-label="Phân trang"
      >
        <PaginationLink
          href={listingHref(query, { page: result.page - 1 })}
          disabled={result.page <= 1}
        >
          <Icon name="arrow" size={16} className="rotate-180" />
          Trang trước
        </PaginationLink>
        <span className="px-1 text-xs tabular-nums text-[var(--color-text-muted)]">
          Trang {result.page}/{totalPages}
        </span>
        <PaginationLink
          href={listingHref(query, { page: result.page + 1 })}
          disabled={result.page >= totalPages}
        >
          Trang sau
          <Icon name="arrow" size={16} />
        </PaginationLink>
      </nav>
    </section>
  );
}