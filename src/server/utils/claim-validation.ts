import { z } from "zod";

export const claimIdSchema = z.string().regex(/^\d+$/).transform(Number)
  .pipe(z.number().int().min(1).max(2_147_483_647));

export const claimDecisionSchema = z.object({
  reason: z.string().trim().min(10),
  amountAwardedVnd: z.number().int().min(0).max(2_147_483_647),
  deductPercent: z.number().min(0).max(100).optional(),
});

export const openClaimSchema = z.object({
  bookingId: z.number().int().positive().max(2_147_483_647),
  conditionReportEntryId: z.number().int().positive().max(2_147_483_647),
  amountRequestedVnd: z.number().int().nonnegative().max(2_147_483_647),
  reason: z.string().trim().min(1),
});
