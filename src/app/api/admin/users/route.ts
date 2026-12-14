import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { listAdminUsers } from "@/server/services/admin-user.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const user = await getCurrentUser();
  return listAdminUsers(user);
});
