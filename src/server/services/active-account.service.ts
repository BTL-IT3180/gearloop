import type { Prisma, PrismaClient, Role } from "@prisma/client";
import { AppError, unauthorized } from "../errors";
import { bookingRepository } from "../repositories/booking.repository";
import { requireActorRole, type ServiceActor } from "../utils/actor";

export type { ServiceActor };

// #279 bước 3: kiểm tra chung trên PostgreSQL cho khiếu nại, tiền cọc và ảnh —
// tài khoản phải tồn tại, còn hoạt động và có đúng vai trò trong DB, không chỉ dựa
// vào role/isActive trong phiên (kể cả khi service được gọi trực tiếp).
export async function assertActiveAccount(
  actor: ServiceActor | null | undefined,
  db: PrismaClient | Prisma.TransactionClient,
  ...allowedRoles: Role[]
): Promise<ServiceActor> {
  if (!actor) throw unauthorized();
  requireActorRole(actor, ...allowedRoles);

  const record = await bookingRepository.findUserById(actor.id, db);
  if (!record) throw unauthorized();
  if (!record.isActive) throw new AppError("ERR-USR-011");
  if (record.role !== actor.role) throw new AppError("ERR-USR-008");
  return actor;
}

/**
 * Kiểm tra tài khoản còn hoạt động và vai trò trong DB thuộc tập allowedRoles.
 * Dùng chung cho các luồng đặt chỗ, bàn giao và tải ảnh biên bản.
 */
export async function assertActiveActor(
  actor: ServiceActor | null | undefined,
  db: PrismaClient | Prisma.TransactionClient,
  ...allowedRoles: Role[]
): Promise<ServiceActor> {
  const current = requireActorRole(actor, ...allowedRoles);

  const record = await bookingRepository.findUserById(current.id, db);
  if (!record) throw unauthorized();
  if (!record.isActive) throw new AppError("ERR-USR-011");
  if (!allowedRoles.includes(record.role)) throw new AppError("ERR-USR-008");
  return { id: record.id, role: record.role };
}
