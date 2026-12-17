import { timingSafeEqual } from "node:crypto";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { settleDueDeposits } from "@/server/services/deposit-history.service";

export const dynamic = "force-dynamic";

export const GET = withApi(async (request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) throw new AppError("ERR-SYS-001");

  const expected = Buffer.from(`Bearer ${secret}`);
  const authorization = Buffer.from(request.headers.get("authorization") ?? "");
  if (
    authorization.length !== expected.length
    || !timingSafeEqual(authorization, expected)
  ) {
    throw new AppError("ERR-SYS-003");
  }

  const result = await settleDueDeposits();
  console.info("[deposits-cron] completed", {
    at: new Date().toISOString(),
    ...result,
  });
  return result;
});
