import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { markNotificationRead } from "@/server/services/notification.service";

export const dynamic = "force-dynamic";

export const POST = withApi(async (_req, ctx) => {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  return markNotificationRead(user, id);
});
