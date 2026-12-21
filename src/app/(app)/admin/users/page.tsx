import { redirect } from "next/navigation";
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { AdminSectionNav } from "@/features/admin/AdminSectionNav";
import { AdminUserManagement } from "@/features/admin/AdminUserManagement";
import { getCurrentUser } from "@/lib/auth";
import { listAdminUsers } from "@/server/services/admin-user.service";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") return <ForbiddenState />;

  const users = await listAdminUsers(user);

  return (
    <div className="page-width max-w-5xl space-y-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[var(--color-text-main)]">
            Quản lý người dùng
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">
            Khóa hoặc mở khóa tài khoản vi phạm, kiểm tra đơn thuê đang diễn ra và lưu lý do vào nhật ký kiểm toán.
          </p>
        </div>
        <AdminSectionNav active="users" />
      </div>

      <AdminUserManagement initialUsers={users} />
    </div>
  );
}
