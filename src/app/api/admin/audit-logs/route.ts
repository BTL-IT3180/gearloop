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
  const fromDate = searchParams.get("from") ?? undefined;
  const toDate = searchParams.get("to") ?? undefined;
  const action = searchParams.get("action") ?? undefined;

  let cursor: { createdAt: Date; id: number } | undefined;
  const rawCursor = searchParams.get("cursor");
  if (rawCursor) {
    try {
      const parsed = JSON.parse(rawCursor);
      if (
        parsed &&
        typeof parsed === "object" &&
        typeof (parsed as { createdAt?: unknown }).createdAt === "string" &&
        Number.isFinite(Number((parsed as { id?: unknown }).id))
      ) {
        cursor = {
          createdAt: new Date(parsed.createdAt as string),
          id: Number(parsed.id),
        };
      }
    } catch {
      // Cursor không hợp lệ → bỏ qua, bắt đầu từ trang đầu.
    }
  }

  return listAdminAuditLogs(user, {
    scope,
    entity,
    limit,
    fromDate,
    toDate,
    action,
    cursor,
  });
});
