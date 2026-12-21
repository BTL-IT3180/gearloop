import { redirect } from "next/navigation";
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { AdminAuditLogViewer } from "@/features/admin/AdminAuditLogViewer";
import { AdminSectionNav } from "@/features/admin/AdminSectionNav";
import { getCurrentUser } from "@/lib/auth";
import { listAdminAuditLogs } from "@/server/services/admin-audit.service";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") return <ForbiddenState />;

  const { logs, hasMore, nextCursor } = await listAdminAuditLogs(user, {
    scope: "all",
    limit: 50,
  });

  return (
    <div className="page-width max-w-5xl space-y-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[var(--color-text-main)]">
            Nhật ký kiểm toán
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">
            Theo dõi toàn bộ dấu vết kiểm toán bất biến của thao tác quản trị và giao dịch hệ thống.
          </p>
        </div>
        <AdminSectionNav active="audit-logs" />
      </div>

      <AdminAuditLogViewer
        initialLogs={logs}
        initialHasMore={hasMore}
        initialCursor={nextCursor}
      />
    </div>
  );
}
