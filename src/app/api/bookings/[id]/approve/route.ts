import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { approveBookingRequest } from "@/server/services/booking.service";

export const dynamic = "force-dynamic";

type BookingActionContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: BookingActionContext) {
  const handler = withApi(async (_req, routeCtx) => {
    const user = await getCurrentUser();
    const { id } = await routeCtx.params;
    return approveBookingRequest(user, id);
  });
  return handler(request, { params: ctx.params });
}
