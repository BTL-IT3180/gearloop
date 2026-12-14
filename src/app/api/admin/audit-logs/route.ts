import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import {
  listAdminAuditLogs,
  type AdminAuditScope,
} from "@/server/services/admin-audit.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req) => {
  const user = await getCurrentUser();
  const { searchParams } = new URL(req.url);
  const rawScope = searchParams.get("scope");
  const scope: AdminAuditScope =
    rawScope === "moderation" ? "moderation" : "all";
  const entity = searchParams.get("entity") ?? undefined;
  const rawLimit = searchParams.get("limit");
  const limit =
    rawLimit !== null && rawLimit.trim() !== "" ? Number(rawLimit) : undefined;

  return listAdminAuditLogs(user, { scope, entity, limit });
});
