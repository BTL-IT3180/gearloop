import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { markAllNotificationsRead } from "@/server/services/notification.service";

export const dynamic = "force-dynamic";

export const POST = withApi(async () => {
  const user = await getCurrentUser();
  return markAllNotificationsRead(user);
});
