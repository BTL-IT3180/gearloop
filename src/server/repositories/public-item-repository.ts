import { prisma } from "../db/client";
import { Prisma } from "@prisma/client";
import type { ItemSort } from "../../lib/validation/item-search";

// Chặn trên payload của cửa sổ FREE: cửa sổ này chỉ phục vụ phần availability của trang chi tiết.
const FREE_DAYS_LIMIT = 366;

// "Hôm nay" đo theo UTC dưới dạng chuỗi YYYY-MM-DD; tính trong truy vấn để server chạy liên tục
// qua nhiều ngày vẫn so đúng mốc ngày hiện tại thay vì dùng mốc lúc module được nạp.
const todayUtc = () => new Date().toISOString().slice(0, 10);

// Mốc ngày dạng YYYY-MM-DD thành Date đầu ngày UTC để so sánh với cột date (kiểu ngày đơn).
const utcDay = (value: string) => new Date(`${value}T00:00:00.000Z`);

export type PublicItemFilters = {
  q?: string;
  categoryId?: number;
  from?: string;
  to?: string;
  sort: ItemSort;
  page: number;
  pageSize: number;
};

const itemCardSelect = {
  id: true,
  title: true,
  description: true,
  replacementValueVnd: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
  // Chỉ lấy tên hiển thị của chủ: không trả email hay hash mật khẩu ra ngoài lớp dữ liệu công khai.
  owner: { select: { fullName: true } },
  photos: { select: { id: true, url: true }, orderBy: { id: "asc" } },
  rateTiers: {
    select: { id: true, minDays: true, maxDays: true, pricePerDayVnd: true },
    orderBy: { minDays: "asc" },
  },
  depositPolicy: { select: { percent: true } },
} satisfies Prisma.ItemSelect;

export type PublicItemCardRow = Prisma.ItemGetPayload<{ select: typeof itemCardSelect }>;

export type PublicItemListPage = { items: PublicItemCardRow[]; total: number };

// Chỉ từng cột tối thiểu cho bước sắp xếp: Prisma không orderBy được theo min của relation rateTiers.
const itemCandidateSelect = {
  id: true,
  createdAt: true,
  rateTiers: { select: { pricePerDayVnd: true } },
} satisfies Prisma.ItemSelect;

type ItemCandidateRow = Prisma.ItemGetPayload<{ select: typeof itemCandidateSelect }>;

// Tin mới nhất trước (createdAt giảm dần); id giảm dần phân xử hòa để kết quả ổn định.
const compareNewest = (a: ItemCandidateRow, b: ItemCandidateRow) => {
  const byCreatedAt = b.createdAt.getTime() - a.createdAt.getTime();
  return byCreatedAt !== 0 ? byCreatedAt : b.id - a.id;
};

// Giá ngày thấp nhất của tin; không có khung giá nào thì là +Infinity để xếp cuối cùng.
const minPrice = (candidate: ItemCandidateRow) =>
  candidate.rateTiers.reduce((min, tier) => Math.min(min, tier.pricePerDayVnd), Number.POSITIVE_INFINITY);

const compareByPrice = (a: ItemCandidateRow, b: ItemCandidateRow, descending: boolean) => {
  // Tin không có khung giá nào luôn xếp cuối, kể cả khi sắp xếp theo giá.
  if (a.rateTiers.length === 0 || b.rateTiers.length === 0) {
    if (a.rateTiers.length === 0 && b.rateTiers.length === 0) return compareNewest(a, b);
    return a.rateTiers.length === 0 ? 1 : -1;
  }
  const priceA = minPrice(a);
  const priceB = minPrice(b);
  if (priceA !== priceB) return descending ? (priceA < priceB ? 1 : -1) : (priceA < priceB ? -1 : 1);
  return compareNewest(a, b);
};

const compareCandidates =
  (sort: ItemSort) =>
    (a: ItemCandidateRow, b: ItemCandidateRow) => {
      if (sort === "price_asc") return compareByPrice(a, b, false);
      if (sort === "price_desc") return compareByPrice(a, b, true);
      return compareNewest(a, b);
    };

export async function findPublicItems(filters: PublicItemFilters): Promise<PublicItemListPage> {
  const where: Prisma.ItemWhereInput = { status: "ACTIVE", owner: { isActive: true } };
  if (filters.categoryId !== undefined) where.categoryId = filters.categoryId;
  if (filters.q !== undefined) {
    where.OR = [
      { title: { contains: filters.q, mode: "insensitive" } },
      { description: { contains: filters.q, mode: "insensitive" } },
    ];
  }

  // Lọc ngày chỉ áp dụng khi có from hoặc to; mặc định khoảng ĐÓNG NGÀY ĐƠN trên ngày còn lại.
  const fromDay = filters.from;
  const toDay = filters.to;
  const rangeStart = fromDay ?? toDay;
  const rangeEnd = toDay ?? fromDay;
  if (rangeStart !== undefined && rangeEnd !== undefined) {
    const fromDate = utcDay(rangeStart);
    const toDate = utcDay(rangeEnd);
    // Loại tin có bất kỳ ngày BOOKED nào giao với khoảng; BLOCKED của chủ không chặn hiển thị.
    where.calendarDays = { none: { kind: "BOOKED", date: { gte: fromDate, lte: toDate } } };
  }

  // Bước 1: lấy toàn bộ ứng viên khớp where, tính tổng từ chính số ứng viên đó.
  const candidates = await prisma.item.findMany({
    where,
    select: itemCandidateSelect,
  });
  const total = candidates.length;

  // Bước 2: sắp xếp trong bộ nhớ theo kiểu yêu cầu, rồi cắt đúng trang hiện tại.
  const sorted = [...candidates].sort(compareCandidates(filters.sort));
  const pageIds = sorted
    .slice((filters.page - 1) * filters.pageSize, filters.page * filters.pageSize)
    .map((candidate) => candidate.id);
  if (pageIds.length === 0) return { items: [], total };

  // Bước 3: chỉ lấy dữ liệu thẻ của trang hiện tại, rồi sắp xếp lại đúng thứ tự pageIds.
  const rows = await prisma.item.findMany({
    where: { id: { in: pageIds } },
    select: itemCardSelect,
  });
  const rowsById = new Map<number, PublicItemCardRow>(rows.map((row) => [row.id, row]));
  const items: PublicItemCardRow[] = [];
  for (const id of pageIds) {
    const row = rowsById.get(id);
    if (row) items.push(row);
  }
  return { items, total };
}

const itemDetailSelect = {
  id: true,
  title: true,
  description: true,
  condition: true,
  replacementValueVnd: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
  owner: { select: { fullName: true, isActive: true } },
  photos: { select: { id: true, url: true }, orderBy: { id: "asc" } },
  rateTiers: {
    select: { id: true, minDays: true, maxDays: true, pricePerDayVnd: true },
    orderBy: { minDays: "asc" },
  },
  depositPolicy: { select: { percent: true } },
  // Cửa sổ FREE từ hôm nay trở đi, chặn trên 366 ngày; service gộp thành khung availability.
  calendarDays: {
    where: { kind: "FREE", date: { gte: utcDay(todayUtc()) } },
    select: { date: true },
    orderBy: { date: "asc" },
    take: FREE_DAYS_LIMIT,
  },
} satisfies Prisma.ItemSelect;

export type PublicItemDetailRow = Prisma.ItemGetPayload<{ select: typeof itemDetailSelect }>;

export async function findPublicItemById(id: number): Promise<PublicItemDetailRow | null> {
  // Không lọc owner.isActive ở đây: service chịu trách nhiệm kiểm tra chủ bị khóa và chọn mã lỗi.
  return prisma.item.findFirst({
    where: { id, status: "ACTIVE" },
    select: itemDetailSelect,
  });
}

const categorySelect = { id: true, name: true } satisfies Prisma.CategorySelect;

export type PublicCategoryRow = Prisma.CategoryGetPayload<{ select: typeof categorySelect }>;

export async function findPublicCategories(): Promise<PublicCategoryRow[]> {
  // Chỉ hiển thị danh mục còn ít nhất một tin công khai (tin ACTIVE của chủ đang hoạt động).
  return prisma.category.findMany({
    where: { items: { some: { status: "ACTIVE", owner: { isActive: true } } } },
    select: categorySelect,
    orderBy: { name: "asc" },
  });
}