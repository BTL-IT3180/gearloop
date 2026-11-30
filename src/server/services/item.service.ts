import type { Session } from "next-auth";
import { AppError, forbidden, unauthorized } from "../errors";
import { requireRole, requireOwnership } from "../../lib/rbac";
import { itemRepository, type ItemWithDetails } from "../repositories/item.repository";
import type { UpdateItemInput } from "../../lib/validation/item";
import { prisma } from "../db/client";

type RbacSession = Pick<Session, "user"> | null | undefined;

export class ItemService {
  /**
   * AC-003-01: Lấy danh sách tin đăng thuộc quyền sở hữu của Owner
   */
  async getMyItems(session: RbacSession): Promise<ItemWithDetails[]> {
    requireRole(session, "OWNER");
    const userId = Number(session?.user?.id);
    if (!Number.isSafeInteger(userId) || userId < 1) throw unauthorized();

    return itemRepository.findByOwnerId(userId);
  }

  /**
   * Lấy chi tiết tin đăng theo ID
   */
  async getItemById(id: number, session?: RbacSession): Promise<ItemWithDetails> {
    const item = await itemRepository.findById(id);
    if (!item) {
      throw new AppError("ERR-USR-004");
    }

    const currentUserId = session?.user?.id ? Number(session.user.id) : null;
    const isOwner = currentUserId !== null && item.ownerId === currentUserId;
    const isAdmin = session?.user?.role === "ADMIN";

    // Nếu tin đang bị ẩn (ARCHIVED) hoặc bị khóa (SUSPENDED), chỉ chủ sở hữu hoặc Admin mới được xem
    if (item.status !== "ACTIVE" && !isOwner && !isAdmin) {
      throw new AppError("ERR-USR-004");
    }

    return item;
  }

  /**
   * AC-003-02..08: Cập nhật thông tin, trạng thái, giá thuê và ảnh của tin đăng
   */
  async updateItem(
    id: number,
    input: UpdateItemInput,
    session: RbacSession
  ): Promise<ItemWithDetails> {
    // 1. Phân quyền: Phải là OWNER
    requireRole(session, "OWNER");

    // 2. Tìm kiếm tin đăng
    const item = await itemRepository.findById(id);
    if (!item) {
      throw new AppError("ERR-USR-004");
    }

    // 3. Phân quyền dữ liệu: Chỉ chủ sở hữu mới được sửa tin của mình (BR-003-01, AC-003-07)
    requireOwnership(item, session);

    // 4. Nếu tin bị Admin khóa (SUSPENDED), Owner không được quyền sửa đổi hoặc mở lại (AC-003-08 / E-R9)
    if (item.status === "SUSPENDED") {
      throw forbidden();
    }

    // 5. Nếu chuyển trạng thái sang ARCHIVED (tạm ẩn tin - AC-003-04, AC-003-05, BR-003-04):
    // Phải kiểm tra không có booking nào đang hoạt động (APPROVED / CONFIRMED hoặc PICKED_UP)
    if (input.status === "ARCHIVED" && item.status !== "ARCHIVED") {
      const activeBookingsCount = await itemRepository.countActiveBookings(id);
      if (activeBookingsCount > 0) {
        throw new AppError("ERR-USR-020");
      }
    }

    // 6. Thực hiện cập nhật trong transaction để đảm bảo toàn vẹn (ADR-006)
    // Sửa giá/tier ở đây độc lập với booking, bảo toàn snapshot tiền của các booking cũ (BR-003-02, AC-003-03)
    return prisma.$transaction(async (tx) => {
      return itemRepository.update(id, input, tx);
    });
  }
}

export const itemService = new ItemService();
