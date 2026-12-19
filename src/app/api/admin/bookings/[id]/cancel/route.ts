import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { emergencyCancelBookingByAdmin } from "@/server/services/booking.service";
import { readJsonBody } from "@/server/utils/validation";

export const dynamic = "force-dynamic";

type AdminBookingCancelContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: AdminBookingCancelContext) {
  const handler = withApi(async (req, routeCtx) => {
    const user = await getCurrentUser();
    const { id } = await routeCtx.params;
    const body = await readJsonBody(req, "ERR-USR-023");
    return emergencyCancelBookingByAdmin(user, id, body);
  });
  return handler(request, { params: ctx.params });
}
