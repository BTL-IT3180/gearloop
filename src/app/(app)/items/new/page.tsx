import { redirect } from "next/navigation";
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { CreateItemForm } from "@/features/items/CreateItemForm";
import { getCurrentUser } from "@/lib/auth";
import {
  listActivePickupPoints,
  listItemCategories,
} from "@/server/services/item.service";

export const dynamic = "force-dynamic";

export default async function NewItemPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role !== "OWNER") {
    return <ForbiddenState requiredRoleLabel="chủ thiết bị" />;
  }

  const [categories, pickupPoints] = await Promise.all([
    listItemCategories(),
    listActivePickupPoints(),
  ]);

  return (
    <div className="page-width py-6 md:py-10">
      <header className="mx-auto mb-6 max-w-3xl space-y-2">
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--color-text-main)]">
          Đăng tin cho thuê thiết bị
        </h1>
        <p className="text-sm leading-relaxed text-[var(--color-text-muted)]">
          Tạo một tin công khai với giá thuê, tiền cọc và lịch rảnh rõ ràng.
        </p>
      </header>
      <CreateItemForm categories={categories} pickupPoints={pickupPoints} />
    </div>
  );
}
