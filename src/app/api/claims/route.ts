import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { openClaim, requireClaimParticipant } from "@/server/services/claim-review.service";
import { parseValidatedInput, readJsonBody } from "@/server/utils/validation";
import { openClaimSchema } from "@/server/utils/claim-validation";

export const POST = withApi(async (request) => {
  const actor = requireClaimParticipant(await getCurrentUser());
  const body = await readJsonBody(request, "ERR-USR-005", ["Thông tin khiếu nại"]);
  const input = parseValidatedInput(openClaimSchema, body, {
    defaultCode: "ERR-USR-005",
    fieldLabels: {
      "": "Thông tin khiếu nại",
      bookingId: "Mã lượt thuê",
      conditionReportEntryId: "Hạng mục hư hỏng",
      amountRequestedVnd: "Số tiền yêu cầu",
      reason: "Lý do mở khiếu nại",
    },
  });
  return openClaim(actor, input);
});
