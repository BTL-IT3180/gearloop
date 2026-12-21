export const CREATE_ITEM_DRAFT_KEY = "gearloop:draft:item:create:v1";
export const EDIT_ITEM_DRAFT_PREFIX = "gearloop:draft:item:edit:v1:";
export const DRAFT_AUTOSAVE_DEBOUNCE_MS = 400;

export function getEditItemDraftKey(itemId: number): string {
  return `${EDIT_ITEM_DRAFT_PREFIX}${itemId}`;
}

export interface DraftDateRange {
  startDate: string;
  endDate: string;
}

export interface DraftRateTier {
  minDays: string;
  maxDays: string;
  pricePerDayVnd: string;
}

export interface CreateItemDraftData {
  title: string;
  categoryId: string;
  description: string;
  condition: string;
  pricePerDayVnd: string;
  replacementValueVnd: string;
  depositPercent: string;
  photoUrls: string[];
  availabilityRanges: DraftDateRange[];
  pickupPointIds: number[];
}

export interface EditItemDraftData {
  title: string;
  condition: string;
  description: string;
  replacementValueVnd: string;
  depositPercent: string;
  tiers: DraftRateTier[];
  photosText: string;
  availStart: string;
  availEnd: string;
  blockStart: string;
  blockEnd: string;
  pickupPointIds: number[];
}

export interface StoredDraft<T> {
  version: 1;
  savedAt: string;
  data: T;
}

function getDefaultStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  );
}

function isDraftDateRangeArray(value: unknown): value is DraftDateRange[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item !== null &&
        typeof item === "object" &&
        typeof (item as DraftDateRange).startDate === "string" &&
        typeof (item as DraftDateRange).endDate === "string",
    )
  );
}

function isDraftRateTierArray(value: unknown): value is DraftRateTier[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item !== null &&
        typeof item === "object" &&
        typeof (item as DraftRateTier).minDays === "string" &&
        typeof (item as DraftRateTier).maxDays === "string" &&
        typeof (item as DraftRateTier).pricePerDayVnd === "string",
    )
  );
}

function isCreateItemDraftData(value: unknown): value is CreateItemDraftData {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.title === "string" &&
    typeof record.categoryId === "string" &&
    typeof record.description === "string" &&
    typeof record.condition === "string" &&
    typeof record.pricePerDayVnd === "string" &&
    typeof record.replacementValueVnd === "string" &&
    typeof record.depositPercent === "string" &&
    isStringArray(record.photoUrls) &&
    isDraftDateRangeArray(record.availabilityRanges) &&
    isNumberArray(record.pickupPointIds)
  );
}

function isEditItemDraftData(value: unknown): value is EditItemDraftData {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.title === "string" &&
    typeof record.condition === "string" &&
    typeof record.description === "string" &&
    typeof record.replacementValueVnd === "string" &&
    typeof record.depositPercent === "string" &&
    isDraftRateTierArray(record.tiers) &&
    typeof record.photosText === "string" &&
    typeof record.availStart === "string" &&
    typeof record.availEnd === "string" &&
    typeof record.blockStart === "string" &&
    typeof record.blockEnd === "string" &&
    isNumberArray(record.pickupPointIds)
  );
}

function sameSortedNumbers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort((x, y) => x - y);
  const sortedB = [...b].sort((x, y) => x - y);
  return sortedA.every((value, index) => value === sortedB[index]);
}

function sameTrimmedStrings(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => value.trim() === b[index].trim());
}

export function isCreateItemDraftDirty(
  current: CreateItemDraftData,
  baseline: CreateItemDraftData,
): boolean {
  if (current.title.trim() !== baseline.title.trim()) return true;
  if (current.categoryId !== baseline.categoryId) return true;
  if (current.description.trim() !== baseline.description.trim()) return true;
  if (current.condition.trim() !== baseline.condition.trim()) return true;
  if (current.pricePerDayVnd.trim() !== baseline.pricePerDayVnd.trim()) return true;
  if (current.replacementValueVnd.trim() !== baseline.replacementValueVnd.trim()) return true;
  if (current.depositPercent.trim() !== baseline.depositPercent.trim()) return true;
  if (!sameTrimmedStrings(current.photoUrls, baseline.photoUrls)) return true;
  if (current.availabilityRanges.length !== baseline.availabilityRanges.length) return true;
  for (let i = 0; i < current.availabilityRanges.length; i++) {
    if (
      current.availabilityRanges[i].startDate !== baseline.availabilityRanges[i].startDate ||
      current.availabilityRanges[i].endDate !== baseline.availabilityRanges[i].endDate
    ) {
      return true;
    }
  }
  if (!sameSortedNumbers(current.pickupPointIds, baseline.pickupPointIds)) return true;
  return false;
}

export function isEditItemDraftDirty(
  current: EditItemDraftData,
  baseline: EditItemDraftData,
): boolean {
  if (current.title.trim() !== baseline.title.trim()) return true;
  if (current.condition.trim() !== baseline.condition.trim()) return true;
  if (current.description.trim() !== baseline.description.trim()) return true;
  if (current.replacementValueVnd.trim() !== baseline.replacementValueVnd.trim()) return true;
  if (current.depositPercent.trim() !== baseline.depositPercent.trim()) return true;
  if (current.photosText.trim() !== baseline.photosText.trim()) return true;
  if (current.availStart !== baseline.availStart) return true;
  if (current.availEnd !== baseline.availEnd) return true;
  if (current.blockStart !== baseline.blockStart) return true;
  if (current.blockEnd !== baseline.blockEnd) return true;
  if (current.tiers.length !== baseline.tiers.length) return true;
  for (let i = 0; i < current.tiers.length; i++) {
    if (
      current.tiers[i].minDays.trim() !== baseline.tiers[i].minDays.trim() ||
      current.tiers[i].maxDays.trim() !== baseline.tiers[i].maxDays.trim() ||
      current.tiers[i].pricePerDayVnd.trim() !== baseline.tiers[i].pricePerDayVnd.trim()
    ) {
      return true;
    }
  }
  if (!sameSortedNumbers(current.pickupPointIds, baseline.pickupPointIds)) return true;
  return false;
}

function saveDraft<T>(
  key: string,
  data: T,
  storage?: Storage | null,
): StoredDraft<T> | null {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return null;
  const draft: StoredDraft<T> = {
    version: 1,
    savedAt: new Date().toISOString(),
    data,
  };
  try {
    target.setItem(key, JSON.stringify(draft));
    return draft;
  } catch {
    return null;
  }
}

function loadDraft<T>(
  key: string,
  guard: (value: unknown) => value is T,
  storage?: Storage | null,
): StoredDraft<T> | null {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return null;
  try {
    const raw = target.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (record.version !== 1 || typeof record.savedAt !== "string") return null;
    if (!guard(record.data)) return null;
    return {
      version: 1,
      savedAt: record.savedAt,
      data: record.data,
    };
  } catch {
    return null;
  }
}

function clearDraft(key: string, storage?: Storage | null): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return;
  try {
    target.removeItem(key);
  } catch {
    // Bỏ qua lỗi bộ nhớ trình duyệt khi không thể xóa nháp.
  }
}

export function saveCreateItemDraft(
  data: CreateItemDraftData,
  storage?: Storage | null,
): StoredDraft<CreateItemDraftData> | null {
  return saveDraft(CREATE_ITEM_DRAFT_KEY, data, storage);
}

export function loadCreateItemDraft(
  storage?: Storage | null,
): StoredDraft<CreateItemDraftData> | null {
  return loadDraft(CREATE_ITEM_DRAFT_KEY, isCreateItemDraftData, storage);
}

export function clearCreateItemDraft(storage?: Storage | null): void {
  clearDraft(CREATE_ITEM_DRAFT_KEY, storage);
}

export function saveEditItemDraft(
  itemId: number,
  data: EditItemDraftData,
  storage?: Storage | null,
): StoredDraft<EditItemDraftData> | null {
  return saveDraft(getEditItemDraftKey(itemId), data, storage);
}

export function loadEditItemDraft(
  itemId: number,
  storage?: Storage | null,
): StoredDraft<EditItemDraftData> | null {
  return loadDraft(getEditItemDraftKey(itemId), isEditItemDraftData, storage);
}

export function clearEditItemDraft(
  itemId: number,
  storage?: Storage | null,
): void {
  clearDraft(getEditItemDraftKey(itemId), storage);
}

export function formatDraftTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
}
