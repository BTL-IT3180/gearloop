import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { deleteSavedSearchAlert } from "@/server/services/saved-search-alert.service";

export const dynamic = "force-dynamic";

export const DELETE = withApi(async (_req, ctx) => {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  return deleteSavedSearchAlert(user, id);
});
