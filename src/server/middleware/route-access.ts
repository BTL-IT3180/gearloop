import type { Role } from "@prisma/client";

// ADR-007 lớp 1: chặn nhóm đường dẫn theo vai trò trước khi tới trang/API.
// Lớp 2 vẫn là requireRole()/assertActiveAdmin() ở đầu service.
export const ROLE_PROTECTED_ROUTES: ReadonlyArray<{ prefix: string; roles: readonly Role[] }> = [
  { prefix: "/admin", roles: ["ADMIN"] },
  { prefix: "/disputes", roles: ["ADMIN"] },
  { prefix: "/api/admin", roles: ["ADMIN"] },
];

export type RouteAccess = "allow" | "unauthenticated" | "forbidden";

function matches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function resolveRouteAccess(pathname: string, role: Role | null | undefined): RouteAccess {
  const rule = ROLE_PROTECTED_ROUTES.find(({ prefix }) => matches(pathname, prefix));
  if (!rule) return "allow";
  if (!role) return "unauthenticated";
  return rule.roles.includes(role) ? "allow" : "forbidden";
}
