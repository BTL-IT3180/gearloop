import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { listOwnerBookings } from "@/server/services/booking.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const user = await getCurrentUser();
  return listOwnerBookings(user);
});
