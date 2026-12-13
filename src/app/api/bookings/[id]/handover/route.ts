import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { getBookingHandoverDetail } from "@/server/services/condition-report.service";

export const dynamic = "force-dynamic";

type BookingHandoverContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: BookingHandoverContext) {
  const handler = withApi(async (_req, routeCtx) => {
    const user = await getCurrentUser();
    const { id } = await routeCtx.params;
    return getBookingHandoverDetail(user, id);
  });
  return handler(request, { params: ctx.params });
}
