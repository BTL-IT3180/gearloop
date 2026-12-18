import Link from "next/link";
import { errorCatalog } from "@/lib/error-catalog";

export function ForbiddenState() {
  const error = errorCatalog["ERR-USR-008"];
  return (
    <section className="state-page">
      <div className="state-content">
        <div className="state-number" aria-hidden="true">
          403
        </div>
        <h1>Bạn không có quyền truy cập trang này.</h1>
        <p>Trang này chỉ dành cho vai trò khác. Hãy quay lại khu vực của tài khoản bạn.</p>
        <div className="state-actions">
          <Link className="action-link action-primary" href="/">
            Về trang chủ
          </Link>
        </div>
        <span className="state-code">{error.message} · ERR-USR-008</span>
      </div>
    </section>
  );
}
