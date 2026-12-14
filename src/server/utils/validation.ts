import type { ZodType, ZodTypeDef } from "zod";
import { errorCatalog, type ActiveErrorCode, type ValidationErrorCode } from "../../lib/error-catalog";
import { AppError } from "../errors";

// Caller chọn mã đúng ngữ cảnh; không dùng lỗi thiếu trường tin đăng cho mọi form.
export function parseInput<T>(
  schema: ZodType<T>,
  input: unknown,
  code: ValidationErrorCode,
  fields?: readonly string[],
): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError(code, fields, 400);
  return result.data;
}

export async function readJsonBody(
  request: Request,
  code: ValidationErrorCode,
  fields?: readonly string[],
): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) throw new AppError(code, fields, 400);
    throw error;
  }
}

export async function parseJsonInput<T>(
  request: Request,
  schema: ZodType<T>,
  code: ValidationErrorCode,
  fields?: readonly string[],
): Promise<T> {
  const input = await readJsonBody(request, code, fields);
  return parseInput(schema, input, code, fields);
}

// Route chọn mã theo ngữ cảnh: lọc ngày sai dùng ERR-USR-002/003, tham số khác sai cấu trúc
// dùng mã mặc định của endpoint. Không dùng lỗi thiếu trường tin đăng cho mọi bộ lọc.
// HTTP status lấy theo catalog của mã lỗi (ví dụ ERR-USR-004 là 404); chỉ ép 400 khi mã thật
// sự là lỗi request, không hạ mọi lỗi parse xuống 400.
export function parseValidatedInput<T>(
  schema: ZodType<T, ZodTypeDef, unknown>,
  input: unknown,
  options: {
    defaultCode: ActiveErrorCode;
    codeByPath?: Readonly<Record<string, ActiveErrorCode>>;
    fieldLabels?: Readonly<Record<string, string>>;
  },
): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    // Chỉ báo lỗi đầu tiên: người dùng cần biết lỗi cần sửa trước tiên.
    const issue = result.error.issues[0];
    const key = issue.path.join(".");
    const code = options.codeByPath?.[key] ?? options.defaultCode;
    const fields = options.fieldLabels ? [options.fieldLabels[key] ?? "bộ lọc"] : undefined;
    const badRequest = errorCatalog[code].status === 400;
    throw new AppError(code, fields, badRequest ? 400 : undefined);
  }
  return result.data;
}