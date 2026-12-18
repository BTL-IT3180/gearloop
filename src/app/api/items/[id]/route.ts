import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { getPublicItemDetail } from "@/server/services/public-item-service";
import { parseValidatedInput, readJsonBody } from "@/server/utils/validation";
import { parseUpdateItemInput } from "@/lib/validation/item";
import { itemIdSchema } from "@/lib/validation/item-search";

// US-004 (E1-F4): GET xem chi tiết một tin công khai, đọc duy nhất, KHÔNG cần đăng nhập (quyết định Q8).
// US-003 (E1-F3): PATCH cập nhật/lưu trữ tin của Owner (import auth động để giữ GET test độc lập với server-only).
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

export async function PATCH(request: Request, ctx: ItemRouteContext) {
  const handler = withApi(async (req, routeCtx) => {
    const { id: rawId } = await routeCtx.params;
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new AppError("ERR-USR-004");
    }

    const rawBody = await readJsonBody(req, "ERR-USR-005", ["Dữ liệu cập nhật"]);
    const input = parseUpdateItemInput(rawBody);
    const [{ auth }, { itemService }] = await Promise.all([
      import("@/features/auth/auth"),
      import("@/server/services/item.service"),
    ]);
    const session = await auth();
    return itemService.updateItem(id, input, session);
  });
  return handler(request, { params: ctx.params });
}
