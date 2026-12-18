import { ForbiddenState } from "@/features/auth/ForbiddenState";

// Đích rewrite của src/middleware.ts khi sai vai trò; middleware đặt HTTP 403.
export const dynamic = "force-dynamic";

export default function ForbiddenPage() {
  return <ForbiddenState />;
}
