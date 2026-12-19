import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { getBookingReviewStatus } from "@/server/services/review.service";

export const dynamic = "force-dynamic";

type BookingReviewStatusContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: BookingReviewStatusContext) {
  const handler = withApi(async (_req, routeCtx) => {
    const user = await getCurrentUser();
    const { id } = await routeCtx.params;
    return getBookingReviewStatus(user, id);
  });
  return handler(request, { params: ctx.params });
}
