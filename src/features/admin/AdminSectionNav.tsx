import Link from "next/link";

export type AdminSectionKey = "users" | "items" | "audit-logs" | "disputes";

const ADMIN_SECTIONS: readonly {
  key: AdminSectionKey;
  label: string;
  href: string;
}[] = [
  { key: "users", label: "Người dùng", href: "/admin/users" },
  { key: "items", label: "Tin đăng", href: "/admin/items" },
  { key: "audit-logs", label: "Nhật ký kiểm toán", href: "/admin/audit-logs" },
  { key: "disputes", label: "Khiếu nại", href: "/disputes" },
];

export function AdminSectionNav({ active }: { readonly active: AdminSectionKey }) {
  return (
    <nav aria-label="Điều hướng quản trị" className="flex flex-wrap gap-2">
      {ADMIN_SECTIONS.map((section) => {
        const isCurrent = section.key === active;
        return (
          <Link
            key={section.key}
            href={section.href}
            aria-current={isCurrent ? "page" : undefined}
            className={`inline-flex h-9 items-center rounded-lg border px-3 text-sm font-medium transition-colors ${
              isCurrent
                ? "border-[var(--color-navy)] bg-[var(--color-navy)] text-white"
                : "border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-muted)]"
            }`}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
