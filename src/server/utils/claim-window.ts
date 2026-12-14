import { AppError } from "../errors";

export const HOUR_MS = 60 * 60 * 1_000;

export function getClaimWindowHours(rawValue: string | undefined): number {
  const hours = rawValue === undefined ? 48 : Number(rawValue);
  if (!Number.isSafeInteger(hours) || hours < 1 || !Number.isSafeInteger(hours * HOUR_MS)) {
    throw new AppError("ERR-SYS-001");
  }
  return hours;
}
