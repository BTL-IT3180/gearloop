import type { Role } from "@prisma/client";
import { requireRole } from "../../lib/rbac";

/**
 * Hợp đồng chung cho thông tin người thực hiện thao tác (actor) ở tầng server.
 * Dùng thống nhất giữa các service (booking, handover, claim, deposit, item, upload, admin, notification)
 * thay vì khai báo lặp lại hoặc import chéo giữa các domain service.
 */
export type ServiceActor = {
  id: number;
  role: Role;
};

export type ActorRbacSession = {
  user: {
    id: string;
    role: Role;
  };
};

export function toRbacSession(
  actor: ServiceActor | null | undefined,
): ActorRbacSession | null {
  return actor ? { user: { id: String(actor.id), role: actor.role } } : null;
}

export function requireActorRole(
  actor: ServiceActor | null | undefined,
  ...allowedRoles: Role[]
): ServiceActor {
  requireRole(toRbacSession(actor), ...allowedRoles);
  return actor as ServiceActor;
}
