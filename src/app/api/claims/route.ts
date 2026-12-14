import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { openClaim, requireClaimParticipant } from "@/server/services/claim-review.service";
import { parseJsonInput } from "@/server/utils/validation";
import { openClaimSchema } from "@/server/utils/claim-validation";

export const POST = withApi(async (request) => {
  const actor = requireClaimParticipant(await getCurrentUser());
  const input = await parseJsonInput(request, openClaimSchema, "ERR-USR-005", ["Thông tin khiếu nại"]);
  return openClaim(actor, input);
});
