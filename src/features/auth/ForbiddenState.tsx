import Link from "next/link";

export function ForbiddenState({
  requiredRoleLabel = "quản trị viên",
}: {
  readonly requiredRoleLabel?: string;
}) {
  return (
    <section className="state-page">
      <div className="state-content">
        <div className="state-number" aria-hidden="true">
          403
        </div>
        <h1>Bạn không có quyền truy cập trang này.</h1>
        <p>
          Trang này chỉ dành cho {requiredRoleLabel}. Bạn có thể quay lại trang
          chủ.
        </p>
        <div className="state-actions">
          <Link className="action-link action-primary" href="/">
            Về trang chủ
          </Link>
        </div>
      </div>
    </section>
  );
}
