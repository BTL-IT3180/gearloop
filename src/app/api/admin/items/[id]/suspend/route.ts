import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { suspendItemListing } from "@/server/services/admin-item.service";
import { readJsonBody } from "@/server/utils/validation";

export const dynamic = "force-dynamic";

export const POST = withApi(async (req, ctx) => {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const body = await readJsonBody(req, "ERR-USR-023");
  return suspendItemListing(user, id, body);
});
