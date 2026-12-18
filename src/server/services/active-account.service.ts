import type { Prisma, PrismaClient, Role } from "@prisma/client";
import { requireRole } from "../../lib/rbac";
import { AppError, unauthorized } from "../errors";
import { bookingRepository } from "../repositories/booking.repository";
import type { ServiceActor } from "./item.service";

// #279 bước 3: kiểm tra chung trên PostgreSQL cho khiếu nại, tiền cọc và ảnh —
// tài khoản phải tồn tại, còn hoạt động và có đúng vai trò trong DB, không chỉ dựa
// vào role/isActive trong phiên (kể cả khi service được gọi trực tiếp).
export async function assertActiveAccount(
  actor: ServiceActor | null | undefined,
  db: PrismaClient | Prisma.TransactionClient,
  ...allowedRoles: Role[]
): Promise<ServiceActor> {
  if (!actor) throw unauthorized();
  requireRole({ user: { id: String(actor.id), role: actor.role } }, ...allowedRoles);

  const record = await bookingRepository.findUserById(actor.id, db);
  if (!record) throw unauthorized();
  if (!record.isActive) throw new AppError("ERR-USR-011");
  if (record.role !== actor.role) throw new AppError("ERR-USR-008");
  return actor;
}
