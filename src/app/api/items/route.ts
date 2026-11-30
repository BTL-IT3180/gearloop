import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { createOwnerItem, listOwnerItems } from "@/server/services/item.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const user = await getCurrentUser();
  return listOwnerItems(user);
});

export const POST = withApi(async (req) => {
  const user = await getCurrentUser();
  let body: unknown;
  try {
    body = await req.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new AppError("ERR-USR-005", ["Dữ liệu JSON"], 400);
    }
    throw error;
  }
  return createOwnerItem(user, body);
});
