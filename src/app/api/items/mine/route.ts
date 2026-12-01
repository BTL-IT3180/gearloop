import { withApi } from "@/server/api/withApi";
import { itemService } from "@/server/services/item.service";
import { auth } from "@/features/auth/auth";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const session = await auth();
  return itemService.getMyItems(session);
});
