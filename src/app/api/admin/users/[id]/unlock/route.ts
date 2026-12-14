import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { unlockUserAccount } from "@/server/services/admin-user.service";
import { readJsonBody } from "@/server/utils/validation";

export const dynamic = "force-dynamic";

export const POST = withApi(async (req, ctx) => {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const body = await readJsonBody(req, "ERR-USR-023");
  return unlockUserAccount(user, id, body);
});
