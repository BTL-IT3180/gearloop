import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { startClaimReview } from "@/server/services/claim-review.service";

export const POST = withApi(async (_req, ctx) => {
  const { id } = await ctx.params;
  return startClaimReview(await getCurrentUser(), id);
});
