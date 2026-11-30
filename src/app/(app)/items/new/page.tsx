import { redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui";
import { CreateItemForm } from "@/features/items/CreateItemForm";
import { getCurrentUser } from "@/lib/auth";
import { errorMessage } from "@/lib/error-catalog";
import { listItemCategories } from "@/server/services/item.service";

export const dynamic = "force-dynamic";

export default async function NewItemPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role !== "OWNER") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm font-medium text-red-700">
              {errorMessage("ERR-USR-008")}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const categories = await listItemCategories();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <CreateItemForm categories={categories} />
    </div>
  );
}
