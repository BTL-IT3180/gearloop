import { redirect } from "next/navigation";
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { AdminItemManagement } from "@/features/admin/AdminItemManagement";
import { AdminSectionNav } from "@/features/admin/AdminSectionNav";
import { getCurrentUser } from "@/lib/auth";
import { listAdminItems } from "@/server/services/admin-item.service";

export const dynamic = "force-dynamic";

export default async function AdminItemsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") return <ForbiddenState />;

  const items = await listAdminItems(user);

  return (
    <div className="page-width max-w-5xl space-y-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[var(--color-text-main)]">
            Quản lý tin đăng
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">
            Tạm ẩn hoặc khôi phục tin cho thuê vi phạm, kiểm tra đơn thuê đang diễn ra và lưu lý do vào nhật ký kiểm toán.
          </p>
        </div>
        <AdminSectionNav active="items" />
      </div>

      <AdminItemManagement initialItems={items} />
    </div>
  );
}
