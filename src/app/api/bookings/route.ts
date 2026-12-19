import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import {
  createBookingRequest,
  listRenterBookings,
} from "@/server/services/booking.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const user = await getCurrentUser();
  return listRenterBookings(user);
});

export const POST = withApi(async (req) => {
  const user = await getCurrentUser();
  let body: unknown;
  try {
    body = await req.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new AppError("ERR-USR-005", ["Thông tin đặt thuê"], 400);
    }
    throw error;
  }
  return createBookingRequest(user, body, { requirePickupPoint: true });
});
