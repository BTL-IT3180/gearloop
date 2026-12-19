import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { getOwnerUtilizationAnalytics } from "@/server/services/owner-utilization.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async (request) => {
  const user = await getCurrentUser();
  const { searchParams } = new URL(request.url);
  return getOwnerUtilizationAnalytics(user, searchParams);
});
