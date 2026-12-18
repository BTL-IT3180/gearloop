import { redirect } from "next/navigation";
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminRootPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") return <ForbiddenState />;
  redirect("/admin/users");
}
