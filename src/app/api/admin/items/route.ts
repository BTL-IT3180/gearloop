import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { listAdminItems } from "@/server/services/admin-item.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const user = await getCurrentUser();
  return listAdminItems(user);
});
