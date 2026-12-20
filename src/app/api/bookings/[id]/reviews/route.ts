import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { createBookingReview } from "@/server/services/review.service";
import { readJsonBody } from "@/server/utils/validation";

export const dynamic = "force-dynamic";

type BookingReviewContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: BookingReviewContext) {
  const handler = withApi(
    async (req, routeCtx) => {
      const user = await getCurrentUser();
      const { id } = await routeCtx.params;
      const body = await readJsonBody(req, "ERR-USR-005", [
        "Thông tin đánh giá",
      ]);
      return createBookingReview(user, id, body);
    },
    { status: 201 },
  );
  return handler(request, { params: ctx.params });
}
