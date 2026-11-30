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
import { listingHref, resolveListingRequest } from "@/features/items/search-state";
import {
  listPublicCategories,
  searchPublicItems,
  type PublicItemListResult,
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
  const className = "action-link action-outline";
  if (disabled) {
    return (
      <span className={`${className} opacity-50`} aria-disabled="true">
        {children}
      </span>
    );
  }
  return (
    <Link className={className} href={href}>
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

  let result: PublicItemListResult;
  try {
    result = await searchPublicItems(query);
  } catch {
    // Lỗi hệ thống (CSDL, Prisma) không được làm sập trang: trả danh sách rỗng để người
    // dùng vẫn thấy khung trang kèm thông báo bằng tiếng Việt.
    result = { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  }
  const categories = await loadCategories();

  // "Hôm nay" đo theo UTC để mốc min của hai ô ngày không lệch múi giờ của máy chủ.
  const todayUtc = new Date().toISOString().slice(0, 10);
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const hasFilters = Boolean(query.q ?? query.categoryId ?? query.from ?? query.to);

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
    <section className="page-width py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Tin cho thuê
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
          Khám phá thiết bị còn trống theo danh mục, mức giá và khoảng ngày bạn cần. Mỗi
          tin đều ghi rõ đơn giá theo ngày, khoản cọc và chủ đồ.
        </p>
      </header>

      {error && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <Icon name="info" size={18} />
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
            <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-1">
              <Button type="submit">Tìm kiếm</Button>
              {hasFilters && (
                <Link className="text-link" href="/items">
                  Xóa bộ lọc
                </Link>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-700">
          Có {result.total} tin cho thuê
        </h2>
        <p className="text-xs text-slate-500">
          Mỗi trang {result.pageSize} tin
        </p>
      </div>

      {result.items.length > 0 ? (
        <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((item) => (
            <Card key={item.id} className="overflow-hidden">
              <Link href={`/items/${item.id}`} className="block">
                <div className="relative aspect-[16/10] w-full bg-slate-100">
                  {item.coverPhotoUrl ? (
                    <Image
                      src={item.coverPhotoUrl}
                      alt={`Ảnh minh họa cho tin ${item.title}`}
                      width={640}
                      height={400}
                      sizes="(max-width: 640px) 100vw, 320px"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400">
                      <Icon name="box" size={26} />
                      <span className="text-xs">Chưa có ảnh</span>
                    </div>
                  )}
                </div>
              </Link>
              <CardHeader className="gap-2">
                <Badge variant="info">{item.category.name}</Badge>
                <CardTitle className="text-base">
                  <Link
                    href={`/items/${item.id}`}
                    className="hover:text-amber-700"
                  >
                    {item.title}
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-1.5">
                <p className="text-lg font-semibold text-slate-900">
                  {formatVnd(item.dailyPriceVnd)}
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    Đơn giá/ngày
                  </span>
                </p>
                {item.depositPercent !== null && (
                  <p className="text-xs text-slate-600">
                    {formatPercent(item.depositPercent)} cọc
                  </p>
                )}
              </CardContent>
              <CardFooter>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Icon name="user" size={14} />
                  Chủ đồ: {item.ownerName}
                </p>
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : (
        <div className="mt-4">
          <EmptyState
            title="Chưa có tin nào phù hợp"
            description="Thử đổi từ khóa, chọn danh mục khác hoặc mở rộng khoảng ngày để xem thêm tin cho thuê."
            action={
              <Link className="action-link action-primary" href="/items">
                Xem tất cả tin cho thuê
              </Link>
            }
          />
        </div>
      )}

      <nav
        className="mt-6 flex flex-wrap items-center gap-3"
        aria-label="Phân trang"
      >
        <PaginationLink
          href={listingHref(query, { page: result.page - 1 })}
          disabled={result.page <= 1}
        >
          <Icon name="arrow" size={16} className="rotate-180" />
          Trang trước
        </PaginationLink>
        <span className="text-xs text-slate-500">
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