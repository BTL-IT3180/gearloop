import { auth } from "@/features/auth/auth";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { itemService } from "@/server/services/item.service";

type MineItemRouteContext = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: MineItemRouteContext) {
  const handler = withApi(async (_req, routeCtx) => {
    const { id: rawId } = await routeCtx.params;
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new AppError("ERR-USR-004");
    }
    const session = await auth();
    return itemService.getItemById(id, session);
  });
  return handler(request, { params: ctx.params });
}
