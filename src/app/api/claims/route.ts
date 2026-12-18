import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { openClaim, requireClaimParticipant } from "@/server/services/claim-review.service";
import { readJsonBody } from "@/server/utils/validation";

export const POST = withApi(async (request) => {
  const actor = requireClaimParticipant(await getCurrentUser());
  const input = await readJsonBody(request, "ERR-USR-005", ["Thông tin khiếu nại"]);
  return openClaim(actor, input);
});
