import { withApi } from "@/server/api/withApi";
import { searchPublicItems } from "@/server/services/public-item-service";
import { parseValidatedInput } from "@/server/utils/validation";
import { itemSearchQuerySchema } from "@/lib/validation/item-search";

// US-004 (E1-F4): tra cứu tin công khai, đọc duy nhất, KHÔNG cần đăng nhập (quyết định Q8) nên
// route này không import auth/requireRole và không giới hạn quyền. Chỉ hỗ trợ GET; tạo/sửa/xoá
// tin của Owner thuộc US-002/US-003 (nằm ở /api/items), ngoài phạm vi. Mọi lỗi (bộ lọc sai, lỗi
// hệ thống) do withApi gói thành { error, code } nên handler chỉ trả data.
// Đường dẫn tách khỏi /api/items vì collection đó là CRUD của Owner theo US-002/US-003.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const handler = withApi(async () => {
    const search = new URL(request.url).searchParams;
    // Chuỗi rỗng vẫn giữ nguyên: schema đã preprocess nên không đẩy lỗi giả vào người dùng.
    const raw = {
      q: search.get("q") ?? undefined,
      categoryId: search.get("categoryId") ?? undefined,
      from: search.get("from") ?? undefined,
      to: search.get("to") ?? undefined,
      sort: search.get("sort") ?? undefined,
      page: search.get("page") ?? undefined,
      pageSize: search.get("pageSize") ?? undefined,
    };
    const query = parseValidatedInput(itemSearchQuerySchema, raw, {
      defaultCode: "ERR-USR-005",
      codeByPath: { from: "ERR-USR-002", to: "ERR-USR-003" },
      fieldLabels: {
        q: "từ khóa tìm kiếm",
        categoryId: "danh mục",
        from: "ngày bắt đầu",
        to: "ngày kết thúc",
        sort: "kiểu sắp xếp",
        page: "trang",
        pageSize: "số tin mỗi trang",
      },
    });
    return searchPublicItems(query);
  });
  return handler(request, { params: Promise.resolve({}) });
}