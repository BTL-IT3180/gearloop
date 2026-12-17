import { NextResponse, type NextRequest } from "next/server";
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
    // Trang tự redirect("/login") bằng đường dẫn tương đối, giữ đúng host trên thanh
    // địa chỉ; req.nextUrl.origin là địa chỉ server tự lắng nghe nên có thể khác host đó.
    return isApi ? apiError("ERR-SYS-003") : NextResponse.next();
  }
  if (isApi) return apiError("ERR-USR-008");
  // Chỉ request tải trang (document) mới nhận HTML 403. Server action (POST tới URL
  // hiện tại, ví dụ nút Đăng xuất) và điều hướng RSC phía client đi tiếp tới trang:
  // trang hiện ForbiddenState (lớp 2) và mỗi action tự kiểm tra quyền.
  const isDocumentRequest = (req.method === "GET" || req.method === "HEAD") && !req.headers.has("rsc");
  return isDocumentRequest ? forbiddenPage(req) : NextResponse.next();
});

// Giữ nguyên URL, hiển thị trang lỗi quyền với HTTP 403 (không che bằng 404).
// NextResponse.rewrite(..., { status }) không giữ được 403: Next ghi đè status bằng
// kết quả render trang đích. Vì vậy lấy HTML của /forbidden (kèm cookie để thanh
// điều hướng đúng người dùng) rồi trả về với status 403. req.nextUrl.origin do Next
// dựng từ địa chỉ server đang lắng nghe, không lấy từ header Host của client.
async function forbiddenPage(req: NextRequest) {
  const page = await fetch(new URL("/forbidden", req.nextUrl.origin), {
    headers: { cookie: req.headers.get("cookie") ?? "", accept: "text/html" },
    cache: "no-store",
  });
  return new NextResponse(page.body, {
    status: errorCatalog["ERR-USR-008"].status,
    headers: {
      "content-type": page.headers.get("content-type") ?? "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export const config = {
  // Cần Node.js runtime vì kiểm tra phiên dùng Prisma.
  runtime: "nodejs",
  matcher: ["/admin/:path*", "/disputes/:path*", "/api/admin/:path*"],
};
