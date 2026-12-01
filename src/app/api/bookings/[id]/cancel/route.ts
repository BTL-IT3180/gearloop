import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { cancelBookingBeforePickup } from "@/server/services/booking.service";

export const dynamic = "force-dynamic";

type BookingActionContext = { params: Promise<{ id: string }> };

async function readOptionalJsonBody(req: Request): Promise<unknown> {
  const raw = await req.text();
  if (!raw.trim()) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new AppError("ERR-USR-005", ["Lý do"], 400);
    }
    throw error;
  }
}

export async function POST(request: Request, ctx: BookingActionContext) {
  const handler = withApi(async (req, routeCtx) => {
    const user = await getCurrentUser();
    const { id } = await routeCtx.params;
    const body = await readOptionalJsonBody(req);
    return cancelBookingBeforePickup(user, id, body);
  });
  return handler(request, { params: ctx.params });
}
