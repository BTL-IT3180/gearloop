import { withApi } from "@/server/api/withApi";
import { parseJsonInput } from "@/server/utils/validation";
import { updateItemSchema } from "@/lib/validation/item";
import { itemService } from "@/server/services/item.service";
import { auth } from "@/features/auth/auth";
import { AppError } from "@/server/errors";

export const dynamic = "force-dynamic";

export const GET = withApi(async (_req, ctx) => {
  const params = await ctx.params;
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new AppError("ERR-USR-004");
  }
  const session = await auth();
  return itemService.getItemById(id, session);
});

export const PATCH = withApi(async (req, ctx) => {
  const params = await ctx.params;
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new AppError("ERR-USR-004");
  }
  const input = await parseJsonInput(req, updateItemSchema, "ERR-USR-005", ["Dữ liệu cập nhật"]);
  const session = await auth();
  return itemService.updateItem(id, input, session);
});
