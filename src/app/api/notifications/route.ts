import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { listUserNotifications } from "@/server/services/notification.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req) => {
  const user = await getCurrentUser();
  const { searchParams } = new URL(req.url);
  const rawLimit = searchParams.get("limit");
  const limit = rawLimit !== null ? Number(rawLimit) : undefined;
  const unreadOnly = searchParams.get("unreadOnly") === "true";

  return listUserNotifications(user, { limit, unreadOnly });
});
