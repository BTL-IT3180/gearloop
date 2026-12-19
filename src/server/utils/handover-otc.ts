import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Prisma, ReportPhase } from "@prisma/client";
import type { ParsedConditionReportEntry } from "../../lib/validation/condition-report";
import {
  HANDOVER_OTC_LENGTH,
  normalizeHandoverOtcCode,
} from "../../lib/validation/condition-report";

const HANDOVER_OTC_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 ký tự dễ đọc (256 % 32 === 0)

export const HANDOVER_OTC_ISSUE_ACTION = "booking.handover_otc.issue";

export type HandoverOtcPair = {
  pickupCode: string;
  returnCode: string;
};

export type StoredPhaseOtcRecord = {
  code: string;
  codeHash: string;
  issuedAt: string;
};

export type StoredHandoverOtcPair = {
  pickup: StoredPhaseOtcRecord;
  return: StoredPhaseOtcRecord;
};

export type HandoverPhaseConfirmationLog = {
  capturedAt: string | null;
  confirmedAt: string | null;
  otcCodeHash: string | null;
  otcUsedAt: string | null;
  idempotencyKey: string | null;
  requestFingerprint: string | null;
};

export type HandoverAuditMetadata = {
  issuedOtc: StoredHandoverOtcPair | null;
  pickup: HandoverPhaseConfirmationLog | null;
  return: HandoverPhaseConfirmationLog | null;
};

export function generateHandoverOtcCode(): string {
  const bytes = randomBytes(HANDOVER_OTC_LENGTH);
  let code = "";
  for (let i = 0; i < HANDOVER_OTC_LENGTH; i += 1) {
    code += HANDOVER_OTC_ALPHABET[bytes[i] % HANDOVER_OTC_ALPHABET.length];
  }
  return code;
}

export function generateHandoverOtcPair(): HandoverOtcPair {
  const pickupCode = generateHandoverOtcCode();
  let returnCode = generateHandoverOtcCode();
  while (returnCode === pickupCode) {
    returnCode = generateHandoverOtcCode();
  }
  return { pickupCode, returnCode };
}

export function hashHandoverOtcCode(
  bookingId: number,
  phase: ReportPhase,
  normalizedCode: string,
): string {
  return createHash("sha256")
    .update(`${bookingId}:${phase}:${normalizedCode}`)
    .digest("hex");
}

export function verifyHandoverOtcHash(
  expectedHash: string,
  candidateHash: string,
): boolean {
  if (
    expectedHash.length === 0 ||
    expectedHash.length !== candidateHash.length ||
    expectedHash.length % 2 !== 0
  ) {
    return false;
  }
  try {
    const expected = Buffer.from(expectedHash, "hex");
    const candidate = Buffer.from(candidateHash, "hex");
    if (expected.length === 0 || expected.length !== candidate.length) {
      return false;
    }
    return timingSafeEqual(expected, candidate);
  } catch {
    return false;
  }
}

export function buildHandoverOtcIssueDetail(params: {
  bookingId: number;
  itemId: number;
  issuedAt: Date;
  pair?: HandoverOtcPair;
}): {
  itemId: number;
  pickup: StoredPhaseOtcRecord;
  return: StoredPhaseOtcRecord;
} {
  const pair = params.pair ?? generateHandoverOtcPair();
  const issuedAtIso = params.issuedAt.toISOString();
  return {
    itemId: params.itemId,
    pickup: {
      code: pair.pickupCode,
      codeHash: hashHandoverOtcCode(params.bookingId, "PICKUP", pair.pickupCode),
      issuedAt: issuedAtIso,
    },
    return: {
      code: pair.returnCode,
      codeHash: hashHandoverOtcCode(params.bookingId, "RETURN", pair.returnCode),
      issuedAt: issuedAtIso,
    },
  };
}

export function computeHandoverRequestFingerprint(params: {
  bookingId: number;
  phase: ReportPhase;
  otcCodeHash: string;
  capturedAt: string;
  note: string | null;
  entries: readonly ParsedConditionReportEntry[];
}): string {
  const canonical = JSON.stringify({
    bookingId: params.bookingId,
    phase: params.phase,
    otcCodeHash: params.otcCodeHash,
    capturedAt: params.capturedAt,
    note: params.note,
    entries: params.entries.map((entry) => ({
      checklistItemId: entry.checklistItemId,
      state: entry.state,
      note: entry.note,
      photoUrl: entry.photoUrl,
    })),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readValidIsoString(value: unknown): string | null {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    return null;
  }
  return value;
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseStoredPhaseOtcRecord(value: unknown): StoredPhaseOtcRecord | null {
  if (!isPlainObject(value)) {
    return null;
  }
  const normalizedCode = normalizeHandoverOtcCode(value.code);
  const codeHash = readNonEmptyString(value.codeHash);
  const issuedAt = readValidIsoString(value.issuedAt);
  if (!normalizedCode || !codeHash || !issuedAt) {
    return null;
  }
  return {
    code: normalizedCode,
    codeHash,
    issuedAt,
  };
}

function parsePhaseConfirmationLog(
  detail: Record<string, unknown>,
  fallbackCreatedAt?: Date,
): HandoverPhaseConfirmationLog {
  const fallbackIso = fallbackCreatedAt ? fallbackCreatedAt.toISOString() : null;
  return {
    capturedAt: readValidIsoString(detail.capturedAt),
    confirmedAt: readValidIsoString(detail.confirmedAt) ?? fallbackIso,
    otcCodeHash: readNonEmptyString(detail.otcCodeHash),
    otcUsedAt: readValidIsoString(detail.otcUsedAt),
    idempotencyKey: readNonEmptyString(detail.idempotencyKey),
    requestFingerprint: readNonEmptyString(detail.requestFingerprint),
  };
}

export function extractHandoverAuditMetadata(
  logs: readonly {
    action: string;
    detail: Prisma.JsonValue | null;
    createdAt?: Date;
  }[],
): HandoverAuditMetadata {
  let issuedOtc: StoredHandoverOtcPair | null = null;
  let pickup: HandoverPhaseConfirmationLog | null = null;
  let returnLog: HandoverPhaseConfirmationLog | null = null;

  for (const log of logs) {
    if (!isPlainObject(log.detail)) {
      continue;
    }

    if (log.action === HANDOVER_OTC_ISSUE_ACTION && issuedOtc === null) {
      const pickupRecord = parseStoredPhaseOtcRecord(log.detail.pickup);
      const returnRecord = parseStoredPhaseOtcRecord(log.detail.return);
      if (pickupRecord && returnRecord) {
        issuedOtc = { pickup: pickupRecord, return: returnRecord };
      }
    } else if (log.action === "booking.pickup" && pickup === null) {
      pickup = parsePhaseConfirmationLog(log.detail, log.createdAt);
    } else if (log.action === "booking.return" && returnLog === null) {
      returnLog = parsePhaseConfirmationLog(log.detail, log.createdAt);
    }
  }

  return {
    issuedOtc,
    pickup,
    return: returnLog,
  };
}
