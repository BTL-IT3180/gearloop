import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { getUserReviewSummary } from "@/server/services/review.service";

export const dynamic = "force-dynamic";

type UserReviewSummaryContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: UserReviewSummaryContext) {
  const handler = withApi(async (_req, routeCtx) => {
    const user = await getCurrentUser();
    const { id } = await routeCtx.params;
    return getUserReviewSummary(user, id);
  });
  return handler(request, { params: ctx.params });
}
