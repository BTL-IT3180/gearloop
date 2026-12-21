import { Badge, type BadgeVariant } from "../ui/badge";
import { GUEST_ROLE_LABEL, ROLE_LABELS, type UserRole } from "./nav-items";

interface RoleBadgeProps {
  readonly role: UserRole | "GUEST";
}

const ROLE_VARIANT: Record<UserRole | "GUEST", BadgeVariant> = {
  ADMIN: "info",
  OWNER: "warning",
  RENTER: "success",
  GUEST: "default",
};

export function RoleBadge({ role }: RoleBadgeProps) {
  const label = role === "GUEST" ? GUEST_ROLE_LABEL : ROLE_LABELS[role];
  return (
    <Badge variant={ROLE_VARIANT[role]} size="sm">
      {label}
    </Badge>
  );
}
