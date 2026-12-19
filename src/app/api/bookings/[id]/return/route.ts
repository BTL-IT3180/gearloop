import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { confirmBookingReturn } from "@/server/services/condition-report.service";

export const dynamic = "force-dynamic";

type BookingActionContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: BookingActionContext) {
  const handler = withApi(async (req, routeCtx) => {
    const user = await getCurrentUser();
    const { id } = await routeCtx.params;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new AppError("ERR-USR-013");
    }

    const idempotencyKey = req.headers.get("idempotency-key");
    return idempotencyKey
      ? confirmBookingReturn(user, id, body, { idempotencyKey })
      : confirmBookingReturn(user, id, body);
  });
  return handler(request, { params: ctx.params });
}
