import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { listMyVouchers } from "@/server/services/voucher.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const user = await getCurrentUser();
  return listMyVouchers(user);
});
