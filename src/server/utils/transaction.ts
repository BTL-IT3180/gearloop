import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../errors";

export const DEFAULT_CONCURRENCY_MAX_RETRIES = 2;
export const DEFAULT_TRANSACTION_MAX_WAIT_MS = 5_000;
export const DEFAULT_TRANSACTION_TIMEOUT_MS = 10_000;
const DEFAULT_BASE_DELAY_MS = 15;

/**
 * Nhận diện lỗi xung đột tương tranh / hết hạn transaction PostgreSQL/Prisma:
 * - P2034: Prisma write conflict / deadlock
 * - P2028: Prisma interactive transaction API error (expired / wait timeout)
 * - 40001: PostgreSQL serialization_failure (kể cả qua P2010 raw query meta.code)
 * - 40P01: PostgreSQL deadlock_detected (kể cả qua P2010 raw query meta.code)
 */
export function isConcurrencyConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as {
    code?: unknown;
    message?: unknown;
    meta?: { code?: unknown };
  };
  if (
    candidate.code === "P2034" ||
    candidate.code === "P2028" ||
    candidate.code === "40001" ||
    candidate.code === "40P01" ||
    candidate.meta?.code === "40001" ||
    candidate.meta?.code === "40P01"
  ) {
    return true;
  }
  if (typeof candidate.message === "string") {
    return (
      candidate.message.includes("40001") ||
      candidate.message.includes("40P01") ||
      candidate.message.includes("could not serialize access") ||
      candidate.message.includes("deadlock detected")
    );
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export type TransactionRetryOptions = {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  maxWait?: number;
  timeout?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  onRetry?: (attempt: number, error: unknown) => void;
};

/**
 * Thực thi transaction PostgreSQL kèm cấu hình timeout/maxWait rõ ràng và retry có giới hạn
 * khi gặp lỗi tương tranh (P2034 / P2028 / 40001 / 40P01).
 *
 * - Không retry AppError (lỗi nghiệp vụ như ERR-USR-023, ERR-USR-024, ERR-USR-020, ERR-USR-008...).
 * - Khi hết số lần retry (hoặc shouldRetry trả false), chuyển lỗi tương tranh sang AppError("ERR-SYS-002").
 */
export async function runTransactionWithRetry<T>(
  db: PrismaClient,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options: TransactionRetryOptions = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? DEFAULT_CONCURRENCY_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const txOptions = {
    maxWait: options.maxWait ?? DEFAULT_TRANSACTION_MAX_WAIT_MS,
    timeout: options.timeout ?? DEFAULT_TRANSACTION_TIMEOUT_MS,
    ...(options.isolationLevel
      ? { isolationLevel: options.isolationLevel }
      : {}),
  };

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
      if (
        attempt >= maxRetries ||
        (options.shouldRetry && !options.shouldRetry(error, attempt + 1))
      ) {
        throw new AppError("ERR-SYS-002");
      }
      options.onRetry?.(attempt + 1, error);
      const jitterMs = Math.floor(Math.random() * baseDelayMs);
      await sleep(baseDelayMs * (attempt + 1) + jitterMs);
    }
  }
}

/**
 * Nhận diện lỗi xung đột tương tranh hoặc trùng khóa duy nhất (Prisma P2002),
 * dùng cho các luồng ghi một lần như bàn giao (pickup/return condition report).
 */
export function isUniqueOrConcurrencyConflict(error: unknown): boolean {
  if (isConcurrencyConflict(error)) {
    return true;
  }
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/**
 * Quy ước chạy transaction ở mức cô lập Serializable kèm retry tương tranh.
 */
export function runSerializableTransaction<T>(
  db: PrismaClient,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options: Omit<TransactionRetryOptions, "isolationLevel"> = {},
): Promise<T> {
  return runTransactionWithRetry(db, work, {
    ...options,
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  });
}

/**
 * Quy ước chạy transaction quyết định trạng thái booking (approve / cancel):
 * - Chỉ retry xung đột tương tranh xảy ra TRƯỚC khi đọc snapshot quyết định
 *   (ví dụ khóa kiểm duyệt hoặc P2028 chờ lock).
 * - Nếu xung đột xảy ra sau khi đã đọc snapshot (hai thao tác quyết định cùng đua
 *   trên 1 booking, AC-007-06) → dừng retry và trả 409 ERR-SYS-002.
 */
export function runBookingDecisionTransaction<T>(
  db: PrismaClient,
  work: (
    tx: Prisma.TransactionClient,
    markDecisionSnapshotRead: () => void,
  ) => Promise<T>,
  options: Omit<
    TransactionRetryOptions,
    "isolationLevel" | "shouldRetry"
  > = {},
): Promise<T> {
  let decisionSnapshotRead = false;
  return runSerializableTransaction(
    db,
    async (tx) => {
      decisionSnapshotRead = false;
      return work(tx, () => {
        decisionSnapshotRead = true;
      });
    },
    {
      ...options,
      shouldRetry: () => !decisionSnapshotRead,
    },
  );
}
