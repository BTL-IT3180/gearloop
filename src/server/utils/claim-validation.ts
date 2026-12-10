import { z } from "zod";

export const claimIdSchema = z.string().regex(/^\d+$/).transform(Number)
  .pipe(z.number().int().min(1).max(2_147_483_647));
