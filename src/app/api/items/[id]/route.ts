import { withApi } from "@/server/api/withApi";
import { getPublicItemDetail } from "@/server/services/public-item-service";
import { parseValidatedInput } from "@/server/utils/validation";
import { itemIdSchema } from "@/lib/validation/item-search";

// US-004 (E1-F4): xem chi tiết một tin công khai, đọc duy nhất, KHÔNG cần đăng nhập (quyết định Q8)
// nên route này không import auth/requireRole. Chỉ hỗ trợ GET; CRUD của Owner thuộc US-002/US-003.
type ItemRouteContext = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: ItemRouteContext) {
  const handler = withApi(async () => {
    const { id } = await ctx.params;
    // Tham số [id] rỗng hoặc không phải số dương đều trả 404 ERR-USR-004: không phân biệt định dạng
    // sai với tin không tồn tại, đang bị khóa hoặc đã ARCHIVED/SUSPENDED để không tiết lộ tin tồn tại.
    const itemId = parseValidatedInput(itemIdSchema, id, { defaultCode: "ERR-USR-004" });
    return getPublicItemDetail(itemId);
  });
  return handler(request, { params: ctx.params });
}