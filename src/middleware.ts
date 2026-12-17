import { NextResponse } from "next/server";
import { auth } from "@/features/auth/auth";
import type { ApiFailure } from "@/lib/api-response";
import { errorCatalog, type ActiveErrorCode } from "@/lib/error-catalog";
import { resolveRouteAccess } from "@/server/middleware/route-access";

function apiError(code: ActiveErrorCode) {
  const { message, status } = errorCatalog[code];
  return NextResponse.json({ error: message, code } satisfies ApiFailure, { status });
}

// auth() chạy lại callback jwt → validateSessionToken đọc PostgreSQL mỗi request:
// tài khoản bị khóa, phiên đã thu hồi hoặc quá 8 giờ đều thành chưa đăng nhập,
// và vai trò lấy từ DB chứ không tin vai trò ghi trong token.
export default auth((req) => {
  const { pathname } = req.nextUrl;
  const access = resolveRouteAccess(pathname, req.auth?.user?.role);
  if (access === "allow") return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
  if (access === "unauthenticated") {
    return isApi ? apiError("ERR-SYS-003") : NextResponse.redirect(new URL("/login", req.nextUrl.origin));
  }
  if (isApi) return apiError("ERR-USR-008");
  // Giữ nguyên URL, hiển thị trang lỗi quyền với HTTP 403 (không che bằng 404).
  return NextResponse.rewrite(new URL("/forbidden", req.nextUrl.origin), {
    status: errorCatalog["ERR-USR-008"].status,
  });
});

export const config = {
  // Cần Node.js runtime vì kiểm tra phiên dùng Prisma.
  runtime: "nodejs",
  matcher: ["/admin/:path*", "/disputes/:path*", "/api/admin/:path*"],
};
