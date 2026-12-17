import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../errors";

export const DEFAULT_CONCURRENCY_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 15;

/**
 * Nhận diện lỗi xung đột tương tranh PostgreSQL/Prisma
 * (serialization failure 40001 / P2034 hoặc deadlock detected 40P01).
 */
export function isConcurrencyConflict(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2034";
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as {
    code?: unknown;
    meta?: { code?: unknown };
  };
  return (
    candidate.code === "P2034" ||
    candidate.code === "40001" ||
    candidate.code === "40P01" ||
    candidate.meta?.code === "40001" ||
    candidate.meta?.code === "40P01"
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export type TransactionRetryOptions = {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  maxRetries?: number;
  baseDelayMs?: number;
  onRetry?: (attempt: number, error: unknown) => void;
};

/**
 * Thực thi transaction PostgreSQL kèm retry có giới hạn khi gặp lỗi tương tranh
 * (40001 / P2034 serialization failure hoặc 40P01 deadlock).
 *
 * - Không retry AppError (lỗi nghiệp vụ như ERR-USR-023, ERR-USR-024, ERR-USR-008...).
 * - Khi hết số lần retry, chuyển lỗi tương tranh sang AppError("ERR-SYS-002").
 */
export async function runTransactionWithRetry<T>(
  db: PrismaClient,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options: TransactionRetryOptions = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? DEFAULT_CONCURRENCY_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const txOptions = options.isolationLevel
    ? { isolationLevel: options.isolationLevel }
    : undefined;

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await db.$transaction(work, txOptions);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      if (!isConcurrencyConflict(error)) {
        throw error;
      }
      if (attempt >= maxRetries) {
        throw new AppError("ERR-SYS-002");
      }
      options.onRetry?.(attempt + 1, error);
      const jitterMs = Math.floor(Math.random() * baseDelayMs);
      await sleep(baseDelayMs * (attempt + 1) + jitterMs);
    }
  }
}
