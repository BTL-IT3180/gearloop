import { z } from "zod";
import { errorMessage } from "../error-catalog";
import { calendarDateSchema } from "./date-range";

export const itemSortValues = ["newest", "price_asc", "price_desc"] as const;
export type ItemSort = (typeof itemSortValues)[number];

// Chuỗi rỗng/khoảng trắng trong query (vd ?from=) được coi như người dùng bỏ chọn bộ lọc đó.
const keywordMessage = "Từ khóa tìm kiếm tối đa 100 ký tự.";
const categoryMessage = "Danh mục không hợp lệ.";
const sortMessage = "Kiểu sắp xếp không hợp lệ.";
const pageMessage = "Trang phải từ 1 trở lên.";
const pageSizeRangeMessage = "Số tin mỗi trang phải từ 1 trở lên.";
const pageSizeLimitMessage = "Mỗi trang tối đa 48 tin.";
const filtersMessage = "Bộ lọc tìm kiếm không hợp lệ.";
const itemUnavailableMessage = errorMessage("ERR-USR-004");

// Một trường query có trạng thái "bỏ chọn": chuỗi rỗng (và trường thiếu) được gộp với schema
// thật rồi chuẩn hóa về undefined hoặc giá trị mặc định. KHÔNG dùng z.preprocess: preprocess
// trong Zod 3.23 làm output suy luận thành unknown, mất kiểu của cả schema nên mọi nơi dùng bộ
// lọc phải tự ép kiểu tay.
const optionalBlank = <TSchema extends z.ZodTypeAny>(schema: TSchema) =>
  z.union([z.literal(""), schema]).optional();

// Từ khóa được trim TRƯỚC khi kiểm tra tối đa 100 ký tự: trim bằng transform rồi pipe sang
// chuỗi có giới hạn, nhờ đó 100 ký tự sau khi cắt khoảng trắng vẫn hợp lệ.
const qSchema = optionalBlank(
  z
    .string({ invalid_type_error: keywordMessage })
    .transform((value) => value.trim())
    .pipe(z.string({ invalid_type_error: keywordMessage }).max(100, keywordMessage)),
).transform((value) => (value === undefined || value === "" ? undefined : value));

const categoryIdSchema = optionalBlank(
  z
    .coerce.number({ invalid_type_error: categoryMessage })
    .int(categoryMessage)
    .positive(categoryMessage),
).transform((value) => (value === undefined || value === "" ? undefined : value));

// Ngày lọc giữ nguyên định dạng YYYY-MM-DD, kiểm tra là ngày thật theo calendarDateSchema.
const filterDateSchema = optionalBlank(calendarDateSchema).transform(
  (value) => (value === undefined || value === "" ? undefined : value),
);

// Kiểu sắp xếp luôn có giá trị: rỗng hoặc thiếu đều rơi về mặc định.
const sortSchema = optionalBlank(
  z.enum(itemSortValues, { message: sortMessage }),
).transform((value) => (value === undefined || value === "" ? "newest" : value));

const pageSchema = optionalBlank(
  z.coerce
    .number({ invalid_type_error: pageMessage })
    .int(pageMessage)
    .min(1, pageMessage),
).transform((value) => (value === undefined || value === "" ? 1 : value));

const pageSizeSchema = optionalBlank(
  z
    .coerce.number({ invalid_type_error: pageSizeLimitMessage })
    .int(pageSizeLimitMessage)
    .min(1, pageSizeRangeMessage)
    .max(48, pageSizeLimitMessage),
).transform((value) => (value === undefined || value === "" ? 12 : value));

export const itemSearchQuerySchema = z
  .object(
    {
      q: qSchema,
      categoryId: categoryIdSchema,
      from: filterDateSchema,
      to: filterDateSchema,
      sort: sortSchema,
      page: pageSchema,
      pageSize: pageSizeSchema,
    },
    { required_error: filtersMessage, invalid_type_error: filtersMessage },
  )
  .superRefine((value, ctx) => {
    // Ràng buộc trên cả object, so chuỗi ISO đúng thứ tự như dateRangeSchema. "Hôm nay" đo
    // theo UTC (new Date() là thời điểm hiện tại; toISOString().slice(0,10) lấy ngày
    // YYYY-MM-DD theo UTC) để mốc so sánh không bị lệch múi giờ của máy chủ.
    const todayUtc = new Date().toISOString().slice(0, 10);
    if (value.from !== undefined && value.from < todayUtc) {
      ctx.addIssue({ code: "custom", path: ["from"], message: errorMessage("ERR-USR-002") });
    }
    if (value.from !== undefined && value.to !== undefined && value.to < value.from) {
      ctx.addIssue({ code: "custom", path: ["to"], message: errorMessage("ERR-USR-003") });
    }
  });

export type ItemSearchQuery = z.infer<typeof itemSearchQuerySchema>;

const itemIdNumberSchema = z
  .coerce.number({ invalid_type_error: itemUnavailableMessage })
  .int(itemUnavailableMessage)
  .positive(itemUnavailableMessage);

// Tham số động [id] của route; rỗng/thiếu hoặc không phải số dương đều không khả dụng, nên
// nhánh rỗng chỉ phân biệt "không truyền id" khỏi "sai định dạng" rồi bị loại, giữ số dương.
// Cả hai nhánh sai đều dùng chung thông điệp ERR-USR-004 nên union lấy lại đúng thông điệp đó
// thay cho lỗi "Invalid input" mặc định của union.
export const itemIdSchema = z
  .union([z.literal(""), itemIdNumberSchema], {
    errorMap: () => ({ message: itemUnavailableMessage }),
  })
  .optional()
  .refine((value): value is number => value !== undefined && value !== "", {
    message: itemUnavailableMessage,
  });

export type ItemIdParam = z.infer<typeof itemIdSchema>;