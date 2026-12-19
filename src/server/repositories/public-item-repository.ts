import { prisma } from "../db/client";
import { Prisma, type PrismaClient } from "@prisma/client";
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

// Một ngày UTC đúng 24 giờ; dùng để đếm số ngày của khoảng lọc [from, to] (tính cả hai đầu).
const DAY_MS = 24 * 60 * 60 * 1000;

// Thoát ký tự đại diện của LIKE để từ khóa "%" hay "_" chỉ khớp đúng ký tự đó (ESCAPE '\').
const likePattern = (keyword: string) => `%${keyword.replace(/[\\%_]/g, "\\$&")}%`;

// Thứ tự cố định: khóa sắp xếp chính, rồi createdAt giảm dần, cuối cùng id giảm dần (duy nhất)
// để hai tin cùng giá trị sắp xếp luôn có thứ tự như nhau giữa các trang (#292).
// Tin không có bậc giá có min_price NULL và luôn xếp cuối ở cả hai chiều giá.
const ORDER_BY: Record<ItemSort, Prisma.Sql> = {
  newest: Prisma.sql`"createdAt" DESC, id DESC`,
  price_asc: Prisma.sql`min_price ASC NULLS LAST, "createdAt" DESC, id DESC`,
  price_desc: Prisma.sql`min_price DESC NULLS LAST, "createdAt" DESC, id DESC`,
};

/**
 * #292 (E4-F4-T6): lọc, đếm, sắp xếp và phân trang ngay trong PostgreSQL bằng MỘT câu lệnh,
 * nên tổng và trang hiện tại cùng đọc một snapshot. Tin chỉ vào kết quả khi tin ACTIVE, chủ
 * đang hoạt động và — nếu có lọc ngày — MỌI ngày trong [from, to] có dòng CalendarDay FREE.
 * Ngày BLOCKED, BOOKED hay thiếu dòng đều làm số ngày FREE nhỏ hơn số ngày của khoảng.
 */
export async function findPublicItems(filters: PublicItemFilters): Promise<PublicItemListPage> {
  const conditions: Prisma.Sql[] = [Prisma.sql`i.status = 'ACTIVE'`, Prisma.sql`u."isActive" = true`];
  if (filters.categoryId !== undefined) {
    conditions.push(Prisma.sql`i."categoryId" = ${filters.categoryId}`);
  }
  if (filters.q !== undefined) {
    const pattern = likePattern(filters.q);
    conditions.push(
      Prisma.sql`(i.title ILIKE ${pattern} ESCAPE '\\' OR i.description ILIKE ${pattern} ESCAPE '\\')`,
    );
  }

  // Lọc ngày chỉ áp dụng khi có from hoặc to; thiếu một đầu thì là khoảng một ngày.
  const rangeStart = filters.from ?? filters.to;
  const rangeEnd = filters.to ?? filters.from;
  if (rangeStart !== undefined && rangeEnd !== undefined) {
    const dayCount = Math.round((utcDay(rangeEnd).getTime() - utcDay(rangeStart).getTime()) / DAY_MS) + 1;
    // @@unique([itemId, date]) bảo đảm mỗi ngày tối đa một dòng, nên đếm đủ dayCount = đủ mọi ngày FREE.
    conditions.push(Prisma.sql`(
      SELECT COUNT(*) FROM "CalendarDay" cd
      WHERE cd."itemId" = i.id AND cd.kind = 'FREE'
        AND cd.date BETWEEN ${rangeStart}::date AND ${rangeEnd}::date
    ) = ${dayCount}`);
  }

  const offset = (filters.page - 1) * filters.pageSize;
  const [result] = await prisma.$queryRaw<{ total: number; ids: number[] }[]>`
    WITH filtered AS (
      SELECT i.id, i."createdAt",
        (SELECT MIN(rt."pricePerDayVnd") FROM "RateTier" rt WHERE rt."itemId" = i.id) AS min_price
      FROM "Item" i
      JOIN "User" u ON u.id = i."ownerId"
      WHERE ${Prisma.join(conditions, " AND ")}
    ),
    page AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ${ORDER_BY[filters.sort]}) AS position
      FROM filtered
      ORDER BY position
      LIMIT ${filters.pageSize} OFFSET ${offset}
    )
    SELECT (SELECT COUNT(*) FROM filtered)::int AS total,
      COALESCE((SELECT array_agg(id ORDER BY position) FROM page), ARRAY[]::int[]) AS ids
  `;
  const total = result?.total ?? 0;
  const pageIds = result?.ids ?? [];
  if (pageIds.length === 0) return { items: [], total };

  // Chỉ lấy dữ liệu thẻ của trang hiện tại, rồi xếp lại đúng thứ tự trang do SQL trả về.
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
  // Chỉ lấy điểm nhận đồ công khai đã kiểm duyệt (ACTIVE) gắn với chính tin này; không chọn createdById.
  pickupPoints: {
    where: { pickupPoint: { status: "ACTIVE" } },
    orderBy: [{ pickupPoint: { name: "asc" } }, { pickupPointId: "asc" }],
    select: {
      pickupPoint: {
        select: {
          id: true,
          name: true,
          publicAddress: true,
          district: true,
          city: true,
          note: true,
        },
      },
    },
  },
  // Cửa sổ FREE từ hôm nay trở đi, chặn trên 366 ngày; service gộp thành khung availability.
  calendarDays: {
    where: { kind: "FREE", date: { gte: utcDay(todayUtc()) } },
    select: { date: true },
    orderBy: { date: "asc" },
    take: FREE_DAYS_LIMIT,
  },
} satisfies Prisma.ItemSelect;

export type PublicItemDetailRow = Prisma.ItemGetPayload<{ select: typeof itemDetailSelect }>;

export async function findPublicItemById(
  id: number,
  db: PrismaClient = prisma,
): Promise<PublicItemDetailRow | null> {
  // Không lọc owner.isActive ở đây: service chịu trách nhiệm kiểm tra chủ bị khóa và chọn mã lỗi.
  return db.item.findFirst({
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