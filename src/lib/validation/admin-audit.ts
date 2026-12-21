import { z, ZodError } from "zod";
import { AppError } from "../../server/errors";

const MAX_WINDOW_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const calendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return (
        Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    },
  );

const optionalPositiveInt = z
  .string()
  .regex(/^\d+$/)
  .refine((value) => {
    const n = Number(value);
    return Number.isSafeInteger(n) && n >= 1 && n <= 2_147_483_647;
  })
  .optional()
  .transform((value) => (value === undefined ? undefined : Number(value)));

export const exportAuditLogQuerySchema = z.object({
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
  action: z
    .string()
    .optional()
    .transform(
      (value) =>
        value === undefined || value === "" ? undefined : value.trim(),
    ),
  entityType: z
    .string()
    .optional()
    .transform(
      (value) =>
        value === undefined || value === "" ? undefined : value.trim(),
    ),
  entityId: z
    .string()
    .optional()
    .transform(
      (value) => (value === undefined || value === "" ? undefined : value.trim()),
    ),
  actorId: optionalPositiveInt,
  scope: z.enum(["all", "moderation"]).optional(),
  q: z.string().trim().max(200).optional(),
});

export type ExportAuditLogQueryInput = z.infer<
  typeof exportAuditLogQuerySchema
>;

export type ExportAuditLogQuery = {
  fromDate?: Date;
  toDate?: Date;
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: number;
  scope?: "all" | "moderation";
  q?: string;
};

function startOfDayUtc(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function endOfDayUtc(value: string): Date {
  return new Date(`${value}T23:59:59.999Z`);
}

export function parseExportAuditLogQuery(
  raw: URLSearchParams,
): ExportAuditLogQuery {
  let input: ExportAuditLogQueryInput;
  try {
    input = exportAuditLogQuerySchema.parse({
      from: raw.get("from") ?? undefined,
      to: raw.get("to") ?? undefined,
      action: raw.get("action") ?? undefined,
      entityType: raw.get("entityType") ?? undefined,
      entityId: raw.get("entityId") ?? undefined,
      actorId: raw.get("actorId") ?? undefined,
      scope: raw.get("scope") ?? undefined,
      q: raw.get("q") ?? undefined,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      const field = String(error.issues[0]?.path[0] ?? "");
      const labels: Record<string, string> = {
        from: "Từ ngày",
        to: "Đến ngày",
        action: "Hành động",
        entityType: "Loại đối tượng",
        entityId: "Mã đối tượng",
        actorId: "Mã tác giả",
      };
      throw new AppError("ERR-USR-005", [labels[field] ?? "Tham số lọc"], 400);
    }
    throw new AppError("ERR-USR-005", ["Tham số lọc"], 400);
  }

  const fromDate = input.from ? startOfDayUtc(input.from) : undefined;
  const toDate = input.to ? endOfDayUtc(input.to) : undefined;

  if (fromDate && toDate && toDate < fromDate) {
    throw new AppError("ERR-USR-003");
  }

  if (fromDate && toDate) {
    const windowDays = (toDate.getTime() - fromDate.getTime()) / MS_PER_DAY;
    if (!Number.isFinite(windowDays) || windowDays > MAX_WINDOW_DAYS) {
      throw new AppError("ERR-USR-005", ["Từ ngày", "Đến ngày"], 400);
    }
  }

  return {
    fromDate,
    toDate,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    actorId: input.actorId,
    scope: input.scope,
    q: input.q,
  };
}

export function parseAuditLogCursor(raw: URLSearchParams) {
  if (!raw.has("beforeDate") && !raw.has("beforeId")) return undefined;
  const result = z.object({
    createdAt: z.string().datetime().transform((value) => new Date(value)),
    id: z.coerce.number().int().positive().max(2_147_483_647),
  }).safeParse({ createdAt: raw.get("beforeDate"), id: raw.get("beforeId") });
  if (!result.success) throw new AppError("ERR-USR-005", ["Trang nhật ký"], 400);
  return result.data;
}
