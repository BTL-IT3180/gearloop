import { ROLE_LABELS } from "@/components/layout/nav-items";
import Link from "next/link";
import { logoutAction } from "./actions";
import { getCurrentUser } from "@/lib/auth";

export async function AuthNav() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Link href="/login" className="hover:text-emerald-700">
        Đăng nhập
      </Link>
    );
  }

  return (
    <>
      <span className="text-slate-600">
        {user.name} · {ROLE_LABELS[user.role]}
      </span>
      <form action={logoutAction}>
        <button type="submit" className="hover:text-emerald-700">
          Đăng xuất
        </button>
      </form>
    </>
  );
}
