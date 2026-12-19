import { AppError } from "../../server/errors";

export const MAX_CONDITION_PHOTO_BYTES = 5 * 1024 * 1024;
export const MIN_CONDITION_PHOTOS = 1;
export const MAX_CONDITION_PHOTOS = 10;
export const ALLOWED_CONDITION_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
] as const;
export const MAX_CAPTURE_FUTURE_SKEW_MS = 10 * 60 * 1000;
export const HANDOVER_OTC_LENGTH = 6;
export const MAX_HANDOVER_IDEMPOTENCY_KEY_LENGTH = 128;

const HANDOVER_OTC_REGEX = /^[A-Z0-9]{6}$/;
const HANDOVER_IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9._:-]{1,128}$/;

export function normalizeHandoverOtcCode(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const normalized = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (!HANDOVER_OTC_REGEX.test(normalized)) {
    return null;
  }
  return normalized;
}

export function getHandoverOtcError(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) {
    return "Vui lòng nhập mã xác thực bàn giao (OTC) gồm 6 ký tự.";
  }
  if (!normalizeHandoverOtcCode(raw)) {
    return "Mã xác thực bàn giao (OTC) phải gồm đúng 6 ký tự chữ hoặc số.";
  }
  return null;
}

export function parseHandoverIdempotencyKey(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== "string") {
    throw new AppError("ERR-USR-005", ["Khóa chống gửi trùng (idempotencyKey)"], 400);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (
    trimmed.length > MAX_HANDOVER_IDEMPOTENCY_KEY_LENGTH ||
    !HANDOVER_IDEMPOTENCY_KEY_REGEX.test(trimmed)
  ) {
    throw new AppError("ERR-USR-005", ["Khóa chống gửi trùng (idempotencyKey)"], 400);
  }
  return trimmed;
}

const MAX_REPORT_NOTE_LENGTH = 2000;
const MAX_ENTRY_NOTE_LENGTH = 1000;
const MAX_PHOTO_URL_LENGTH = 2000;

const ISO_DATETIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})?$/i;
const CONDITION_PHOTO_URL_REGEX =
  /^\/api\/uploads\/condition-photos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png))$/;

export function extractConditionPhotoFilename(photoUrl: string): string | null {
  const match = CONDITION_PHOTO_URL_REGEX.exec(photoUrl.trim());
  return match ? match[1] : null;
}

export type ConditionPhotoMimeType =
  (typeof ALLOWED_CONDITION_PHOTO_MIME_TYPES)[number];

export type ConditionPhotoFormat = "jpg" | "png";

export type ChecklistTemplateSpec = {
  readonly id: number;
  readonly label: string;
  readonly required: boolean;
};

export type ParsedConditionReportEntry = {
  checklistItemId: number;
  labelSnapshot: string;
  requiredSnapshot: boolean;
  state: "OK" | "NOT_OK";
  note: string | null;
  photoUrl: string | null;
};

export type ParsedConditionReportInput = {
  note: string | null;
  capturedAt: string;
  entries: ParsedConditionReportEntry[];
  photoCount: number;
  notOkCount: number;
};

export function detectConditionPhotoFormat(
  bytes: Uint8Array,
): ConditionPhotoFormat | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpg";
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  return null;
}

export function isValidConditionPhotoUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_PHOTO_URL_LENGTH) {
    return false;
  }
  // Chỉ nhận ảnh do hệ thống lưu (#281): URL ngoài có thể bị tráo nội dung sau khi ký biên bản
  // và bỏ qua kiểm tra quyền, định dạng, dung lượng của luồng tải ảnh.
  return CONDITION_PHOTO_URL_REGEX.test(trimmed);
}

export function getCapturedAtError(
  raw: unknown,
  now: Date = new Date(),
): string | null {
  if (typeof raw !== "string" || !raw.trim()) {
    return "Vui lòng chọn thời điểm chụp ảnh thực tế.";
  }
  const trimmed = raw.trim();
  if (!ISO_DATETIME_REGEX.test(trimmed)) {
    return "Thời điểm chụp ảnh thực tế không đúng định dạng.";
  }

  const parsed = new Date(trimmed);
  const ms = parsed.getTime();
  if (Number.isNaN(ms)) {
    return "Thời điểm chụp ảnh thực tế không hợp lệ.";
  }
  if (ms > now.getTime() + MAX_CAPTURE_FUTURE_SKEW_MS) {
    return "Thời điểm chụp ảnh không được vượt quá hiện tại quá 10 phút.";
  }

  return null;
}

export function parseCapturedAt(
  raw: unknown,
  now: Date = new Date(),
): string {
  const capturedError = getCapturedAtError(raw, now);
  if (capturedError) {
    throw new AppError("ERR-USR-005", [capturedError], 400);
  }
  return new Date((raw as string).trim()).toISOString();
}

export function validateConditionPhotoFile(input: {
  size: number;
  type: string;
  bytes: Uint8Array;
  capturedAt: unknown;
  now?: Date;
}): { format: ConditionPhotoFormat; mimeType: ConditionPhotoMimeType; capturedAt: string } {
  if (!Number.isFinite(input.size) || input.size <= 0 || input.bytes.length === 0) {
    throw new AppError("ERR-USR-005", ["Tệp ảnh rỗng, vui lòng chọn ảnh khác"], 400);
  }

  if (
    input.size > MAX_CONDITION_PHOTO_BYTES ||
    input.bytes.length > MAX_CONDITION_PHOTO_BYTES
  ) {
    throw new AppError("ERR-USR-005", ["Ảnh dung lượng ≤ 5MB"], 400);
  }

  const normalizedType = input.type.trim().toLowerCase();
  if (
    normalizedType !== "" &&
    normalizedType !== "application/octet-stream" &&
    normalizedType !== "image/jpeg" &&
    normalizedType !== "image/png"
  ) {
    throw new AppError("ERR-USR-005", ["Ảnh đúng định dạng JPG hoặc PNG"], 400);
  }

  // Tin chữ ký nhị phân thật (magic bytes): PNG đổi tên thành JPG vẫn nhận dạng PNG, tệp giả chữ ký bị từ chối.
  const detected = detectConditionPhotoFormat(input.bytes);
  if (!detected) {
    throw new AppError("ERR-USR-005", ["Ảnh đúng định dạng JPG hoặc PNG"], 400);
  }

  const resolvedMimeType: ConditionPhotoMimeType =
    detected === "jpg" ? "image/jpeg" : "image/png";

  const capturedAtError = getCapturedAtError(input.capturedAt, input.now);
  if (capturedAtError) {
    const label =
      typeof input.capturedAt !== "string" || !input.capturedAt.trim()
        ? "Dấu thời gian chụp ảnh thực tế"
        : capturedAtError.includes("10 phút")
          ? "Dấu thời gian chụp ảnh không vượt quá hiện tại quá 10 phút"
          : "Dấu thời gian chụp ảnh đúng định dạng";
    throw new AppError("ERR-USR-005", [label], 400);
  }

  return {
    format: detected,
    mimeType: resolvedMimeType,
    capturedAt: new Date((input.capturedAt as string).trim()).toISOString(),
  };
}

function normalizeOptionalText(
  raw: unknown,
  maxLength: number,
): string | null | undefined {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > maxLength) {
    return undefined;
  }
  return trimmed;
}

export function parseConditionReportInput(
  rawInput: unknown,
  templateItems: readonly ChecklistTemplateSpec[],
  now: Date = new Date(),
): ParsedConditionReportInput {
  if (templateItems.length === 0) {
    throw new AppError("ERR-SYS-001");
  }

  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    throw new AppError("ERR-USR-013");
  }

  const raw = rawInput as Record<string, unknown>;

  const reportNote = normalizeOptionalText(raw.note, MAX_REPORT_NOTE_LENGTH);
  if (reportNote === undefined) {
    throw new AppError("ERR-USR-013");
  }

  let capturedAt: string;
  try {
    capturedAt = parseCapturedAt(raw.capturedAt, now);
  } catch {
    throw new AppError("ERR-USR-013");
  }

  if (!Array.isArray(raw.entries)) {
    throw new AppError("ERR-USR-013");
  }

  const templateMap = new Map<number, ChecklistTemplateSpec>();
  for (const item of templateItems) {
    templateMap.set(item.id, item);
  }

  const seenIds = new Set<number>();
  const parsedMap = new Map<number, ParsedConditionReportEntry>();
  let photoCount = 0;
  let notOkCount = 0;

  for (const rawEntry of raw.entries) {
    if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
      throw new AppError("ERR-USR-013");
    }

    const entry = rawEntry as Record<string, unknown>;
    const checklistItemId = Number(entry.checklistItemId);
    if (!Number.isSafeInteger(checklistItemId) || checklistItemId < 1) {
      throw new AppError("ERR-USR-013");
    }

    const template = templateMap.get(checklistItemId);
    if (!template || seenIds.has(checklistItemId)) {
      throw new AppError("ERR-USR-013");
    }
    seenIds.add(checklistItemId);

    if (entry.state !== "OK" && entry.state !== "NOT_OK") {
      throw new AppError("ERR-USR-013");
    }

    const entryNote = normalizeOptionalText(entry.note, MAX_ENTRY_NOTE_LENGTH);
    if (entryNote === undefined) {
      throw new AppError("ERR-USR-013");
    }

    if (entry.state === "NOT_OK") {
      if (!entryNote) {
        throw new AppError("ERR-USR-013");
      }
      notOkCount += 1;
    }

    let photoUrl: string | null = null;
    if (entry.photoUrl !== undefined && entry.photoUrl !== null) {
      if (typeof entry.photoUrl !== "string") {
        throw new AppError("ERR-USR-013");
      }
      const trimmedUrl = entry.photoUrl.trim();
      if (trimmedUrl.length > 0) {
        if (!isValidConditionPhotoUrl(trimmedUrl)) {
          throw new AppError("ERR-USR-013");
        }
        photoUrl = trimmedUrl;
        photoCount += 1;
      }
    }

    parsedMap.set(checklistItemId, {
      checklistItemId,
      labelSnapshot: template.label,
      requiredSnapshot: template.required,
      state: entry.state,
      note: entryNote,
      photoUrl,
    });
  }

  if (seenIds.size !== templateMap.size) {
    throw new AppError("ERR-USR-013");
  }

  if (
    photoCount < MIN_CONDITION_PHOTOS ||
    photoCount > MAX_CONDITION_PHOTOS
  ) {
    throw new AppError("ERR-USR-013");
  }

  const orderedEntries = templateItems.map((item) => {
    const parsed = parsedMap.get(item.id);
    if (!parsed) {
      throw new AppError("ERR-USR-013");
    }
    return parsed;
  });

  return {
    note: reportNote,
    capturedAt,
    entries: orderedEntries,
    photoCount,
    notOkCount,
  };
}

export type ConditionReportEntryFieldError = {
  state?: string;
  note?: string;
  photoUrl?: string;
};

export type ConditionReportDraftValidation = {
  valid: boolean;
  otcCodeError?: string;
  capturedAtError?: string;
  overallNoteError?: string;
  photosError?: string;
  entryErrors: Record<number, ConditionReportEntryFieldError>;
  summaryMessages: string[];
};

export function validateConditionReportDraft(
  draft: {
    otcCode?: unknown;
    capturedAt: unknown;
    note?: string;
    entries: readonly {
      checklistItemId: number;
      state?: string;
      note?: string;
      photoUrl?: string;
    }[];
  },
  templateItems: readonly ChecklistTemplateSpec[],
  now: Date = new Date(),
): ConditionReportDraftValidation {
  const entryErrors: Record<number, ConditionReportEntryFieldError> = {};
  const summaryMessages: string[] = [];

  const otcCodeError =
    draft.otcCode !== undefined
      ? (getHandoverOtcError(draft.otcCode) ?? undefined)
      : undefined;
  if (otcCodeError) {
    summaryMessages.push(otcCodeError);
  }

  const capturedAtError = getCapturedAtError(draft.capturedAt, now) ?? undefined;
  if (capturedAtError) {
    summaryMessages.push(capturedAtError);
  }

  let overallNoteError: string | undefined;
  if (
    typeof draft.note === "string" &&
    draft.note.trim().length > MAX_REPORT_NOTE_LENGTH
  ) {
    overallNoteError = `Ghi chú chung không được vượt quá ${MAX_REPORT_NOTE_LENGTH} ký tự.`;
    summaryMessages.push(overallNoteError);
  }

  const entryMap = new Map<
    number,
    { checklistItemId: number; state?: string; note?: string; photoUrl?: string }
  >();
  for (const entry of draft.entries) {
    entryMap.set(entry.checklistItemId, entry);
  }

  let missingStateCount = 0;
  let missingNotOkNoteCount = 0;
  let noteTooLongCount = 0;
  let invalidPhotoUrlCount = 0;
  let validPhotoCount = 0;

  for (const template of templateItems) {
    const entry = entryMap.get(template.id);
    const fieldError: ConditionReportEntryFieldError = {};

    const state = entry?.state;
    if (state !== "OK" && state !== "NOT_OK") {
      fieldError.state = "Vui lòng chọn Đạt (OK) hoặc Có vấn đề (NOT_OK).";
      missingStateCount += 1;
    }

    const trimmedNote = typeof entry?.note === "string" ? entry.note.trim() : "";
    if (trimmedNote.length > MAX_ENTRY_NOTE_LENGTH) {
      fieldError.note = `Ghi chú hạng mục không được vượt quá ${MAX_ENTRY_NOTE_LENGTH} ký tự.`;
      noteTooLongCount += 1;
    } else if (state === "NOT_OK" && !trimmedNote) {
      fieldError.note =
        "Bắt buộc nhập mô tả chi tiết khi chọn Có vấn đề (NOT_OK).";
      missingNotOkNoteCount += 1;
    }

    const trimmedUrl =
      typeof entry?.photoUrl === "string" ? entry.photoUrl.trim() : "";
    if (trimmedUrl.length > 0) {
      if (!isValidConditionPhotoUrl(trimmedUrl)) {
        fieldError.photoUrl =
          "Ảnh không hợp lệ: chỉ dùng ảnh đã tải lên hệ thống.";
        invalidPhotoUrlCount += 1;
      } else {
        validPhotoCount += 1;
      }
    }

    if (fieldError.state || fieldError.note || fieldError.photoUrl) {
      entryErrors[template.id] = fieldError;
    }
  }

  if (missingStateCount > 0) {
    summaryMessages.push(
      `Còn ${missingStateCount} mục kiểm tra chưa đánh giá (Đạt hoặc Có vấn đề).`,
    );
  }
  if (missingNotOkNoteCount > 0) {
    summaryMessages.push(
      `Có ${missingNotOkNoteCount} mục "Có vấn đề (NOT_OK)" chưa nhập mô tả chi tiết.`,
    );
  }
  if (noteTooLongCount > 0) {
    summaryMessages.push(
      `Có ${noteTooLongCount} mục ghi chú vượt quá ${MAX_ENTRY_NOTE_LENGTH} ký tự.`,
    );
  }
  if (invalidPhotoUrlCount > 0) {
    summaryMessages.push(
      `Có ${invalidPhotoUrlCount} ảnh không hợp lệ: chỉ dùng ảnh đã tải lên hệ thống.`,
    );
  }

  let photosError: string | undefined;
  if (validPhotoCount < MIN_CONDITION_PHOTOS) {
    photosError =
      "Vui lòng tải lên hoặc dán tối thiểu 1 ảnh thực tế minh chứng.";
    summaryMessages.push(photosError);
  } else if (validPhotoCount > MAX_CONDITION_PHOTOS) {
    photosError = `Chỉ được đính kèm tối đa ${MAX_CONDITION_PHOTOS} ảnh thực tế cho mỗi biên bản.`;
    summaryMessages.push(photosError);
  }

  return {
    valid: summaryMessages.length === 0,
    otcCodeError,
    capturedAtError,
    overallNoteError,
    photosError,
    entryErrors,
    summaryMessages,
  };
}
