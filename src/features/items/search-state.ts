// Trạng thái bộ lọc của trang danh sách tin: dùng chung cho route API và SSR của trang /items.
// Bộ lọc sai KHÔNG được làm sập trang — giữ các trường hợp lệ, bỏ trường lỗi và báo thông điệp.
import { itemSearchQuerySchema, type ItemSearchQuery } from "@/lib/validation/item-search";
import { errorCatalog } from "@/lib/error-catalog";

export type ListingRequest = {
  query: ItemSearchQuery;
  // Thông điệp tiếng Việt cần hiển thị cho người dùng; null khi bộ lọc hợp lệ.
  error: string | null;
};

// searchParams của Next có thể là mảng (cùng tên lặp lại) — chỉ lấy giá trị đầu tiên.
export function normalizeSearchParams(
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

// Mã lỗi theo ngữ cảnh của AC-004-06: từ khóa sai cấu trúc giữ thông điệp của chính schema.
const messageByPath: Record<string, string> = {
  from: errorCatalog["ERR-USR-002"].message,
  to: errorCatalog["ERR-USR-003"].message,
};

function messageForIssue(issue: { path: PropertyKey[]; message: string }): string {
  const key = typeof issue.path[0] === "string" ? issue.path[0] : "";
  return messageByPath[key] ?? issue.message ?? "Bộ lọc tìm kiếm không hợp lệ.";
}

// Phân giải bộ lọc: hợp lệ thì trả nguyên trạng; sai thì loại từng khóa gây lỗi rồi thử lại,
// cuối cùng rơi về mặc định của schema (page 1, pageSize 12, sort newest).
export function resolveListingRequest(
  raw: Record<string, unknown>,
): ListingRequest {
  const first = itemSearchQuerySchema.safeParse(raw);
  if (first.success) return { query: first.data, error: null };

  const message = messageForIssue(first.error.issues[0]);
  const kept: Record<string, unknown> = { ...raw };
  for (const issue of first.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && key in kept) delete kept[key];
  }
  const retry = itemSearchQuerySchema.safeParse(kept);
  if (retry.success) return { query: retry.data, error: message };
  return { query: itemSearchQuerySchema.parse({}), error: message };
}

// Liên kết phân trang/phân trang theo bộ lọc đang dùng; số được giữ dạng thô để Zod xử lý.
export function listingHref(
  query: ItemSearchQuery,
  overrides: Partial<
    Record<
      "page" | "pageSize" | "sort" | "q" | "categoryId" | "from" | "to",
      string | number | undefined
    >
  >,
): string {
  const merged = { ...query, ...overrides };
  const params = new URLSearchParams();
  if (typeof merged.q === "string" && merged.q !== "") params.set("q", merged.q);
  if (merged.categoryId !== undefined && merged.categoryId !== "") {
    params.set("categoryId", String(merged.categoryId));
  }
  if (typeof merged.from === "string" && merged.from !== "") params.set("from", merged.from);
  if (typeof merged.to === "string" && merged.to !== "") params.set("to", merged.to);
  if (merged.sort !== undefined && merged.sort !== "newest") params.set("sort", String(merged.sort));
  if (merged.page !== undefined && merged.page !== 1) params.set("page", String(merged.page));
  if (merged.pageSize !== undefined && merged.pageSize !== 12) {
    params.set("pageSize", String(merged.pageSize));
  }
  const search = params.toString();
  return search ? `/items?${search}` : "/items";
}