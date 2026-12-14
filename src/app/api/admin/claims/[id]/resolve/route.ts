import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { requireClaimAdmin, resolveClaim } from "@/server/services/claim-review.service";

export const POST = withApi(async (req, ctx) => {
  const { id } = await ctx.params;
  const actor = await getCurrentUser();
  requireClaimAdmin(actor);
  const input: unknown = await req.json().catch((error: unknown) => {
    if (error instanceof SyntaxError) throw new AppError("ERR-USR-005", ["Quyết định phân xử"]);
    throw error;
  });
  return resolveClaim(actor, id, input);
});
