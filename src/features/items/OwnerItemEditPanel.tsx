"use client";

import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { Button, Input } from "@/components/ui";
import { ConfirmLeaveDialog } from "@/features/items/ConfirmLeaveDialog";
import type { PickupPointOption } from "@/features/items/CreateItemForm";
import {
  clearEditItemDraft,
  DRAFT_AUTOSAVE_DEBOUNCE_MS,
  formatDraftTime,
  isEditItemDraftDirty,
  loadEditItemDraft,
  saveEditItemDraft,
  type EditItemDraftData,
  type StoredDraft,
} from "@/features/items/item-draft";
import type { ApiResponse } from "@/lib/api-response";
import {
  summarizeFieldErrors,
  validateUpdateItemFields,
  type FieldErrors,
} from "@/lib/validation/item";

type RateTierRow = {
  minDays: string;
  maxDays: string;
  pricePerDayVnd: string;
};

export type EditableOwnerItem = {
  readonly id: number;
  readonly title: string;
  readonly description: string | null;
  readonly condition: string | null;
  readonly replacementValueVnd: number;
  readonly depositPercent: number;
  readonly photos: ReadonlyArray<{ readonly url: string; readonly isBaseline: boolean }>;
  readonly rateTiers: ReadonlyArray<{
    readonly minDays: number;
    readonly maxDays: number | null;
    readonly pricePerDayVnd: number;
  }>;
  readonly pickupPointIds?: readonly number[];
};

type LeaveAction =
  | { readonly type: "close" }
  | { readonly type: "navigate"; readonly href: string }
  | null;

function buildEditBaseline(item: EditableOwnerItem): EditItemDraftData {
  return {
    title: item.title,
    condition: item.condition ?? "",
    description: item.description ?? "",
    replacementValueVnd: String(item.replacementValueVnd),
    depositPercent: String(item.depositPercent),
    tiers:
      item.rateTiers.length > 0
        ? item.rateTiers.map((tier) => ({
            minDays: String(tier.minDays),
            maxDays: tier.maxDays === null ? "" : String(tier.maxDays),
            pricePerDayVnd: String(tier.pricePerDayVnd),
          }))
        : [{ minDays: "1", maxDays: "", pricePerDayVnd: "" }],
    photosText: item.photos.map((photo) => photo.url).join("\n"),
    availStart: "",
    availEnd: "",
    blockStart: "",
    blockEnd: "",
    pickupPointIds: [...(item.pickupPointIds ?? [])],
  };
}

export function OwnerItemEditPanel({
  item,
  todayUtc,
  pickupPoints = [],
}: {
  readonly item: EditableOwnerItem;
  readonly todayUtc: string;
  readonly pickupPoints?: readonly PickupPointOption[];
}) {
  const router = useRouter();
  const idPrefix = useId();
  const formRef = useRef<HTMLFormElement | null>(null);
  const baselineRef = useRef<EditItemDraftData>(buildEditBaseline(item));
  const bypassLeaveGuardRef = useRef(false);
  const hasAutosavedRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] =
    useState<StoredDraft<EditItemDraftData> | null>(null);
  const [draftStatusText, setDraftStatusText] = useState<string | null>(null);
  const [leaveAction, setLeaveAction] = useState<LeaveAction>(null);

  const [title, setTitle] = useState(baselineRef.current.title);
  const [condition, setCondition] = useState(baselineRef.current.condition);
  const [description, setDescription] = useState(baselineRef.current.description);
  const [replacementValueVnd, setReplacementValueVnd] = useState(
    baselineRef.current.replacementValueVnd,
  );
  const [depositPercent, setDepositPercent] = useState(
    baselineRef.current.depositPercent,
  );
  const [photosText, setPhotosText] = useState(baselineRef.current.photosText);
  const [tiers, setTiers] = useState<RateTierRow[]>(baselineRef.current.tiers);
  const [availStart, setAvailStart] = useState("");
  const [availEnd, setAvailEnd] = useState("");
  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [selectedPickupPointIds, setSelectedPickupPointIds] = useState<number[]>(
    baselineRef.current.pickupPointIds,
  );

  const currentDraftData = useMemo<EditItemDraftData>(
    () => ({
      title,
      condition,
      description,
      replacementValueVnd,
      depositPercent,
      tiers,
      photosText,
      availStart,
      availEnd,
      blockStart,
      blockEnd,
      pickupPointIds: selectedPickupPointIds,
    }),
    [
      title,
      condition,
      description,
      replacementValueVnd,
      depositPercent,
      tiers,
      photosText,
      availStart,
      availEnd,
      blockStart,
      blockEnd,
      selectedPickupPointIds,
    ],
  );
  const latestDraftDataRef = useRef<EditItemDraftData>(currentDraftData);
  latestDraftDataRef.current = currentDraftData;
  const isDirty = open && isEditItemDraftDirty(currentDraftData, baselineRef.current);

  useEffect(() => {
    const saved = loadEditItemDraft(item.id);
    if (saved && isEditItemDraftDirty(saved.data, baselineRef.current)) {
      setPendingDraft(saved);
    }
  }, [item.id]);

  useEffect(() => {
    if (!open || bypassLeaveGuardRef.current) return;
    if (isDirty) {
      if (pendingDraft) {
        setPendingDraft(null);
      }
      const timer = window.setTimeout(() => {
        const saved = saveEditItemDraft(item.id, currentDraftData);
        if (saved) {
          hasAutosavedRef.current = true;
          const timeText = formatDraftTime(saved.savedAt);
          setDraftStatusText(
            timeText
              ? `Đã tự động lưu nháp lúc ${timeText}.`
              : "Đã tự động lưu nháp.",
          );
        }
      }, DRAFT_AUTOSAVE_DEBOUNCE_MS);
      return () => window.clearTimeout(timer);
    }
    if (hasAutosavedRef.current && !pendingDraft) {
      clearEditItemDraft(item.id);
      hasAutosavedRef.current = false;
      setDraftStatusText(null);
    }
  }, [currentDraftData, isDirty, item.id, open, pendingDraft]);

  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassLeaveGuardRef.current) return;
      saveEditItemDraft(item.id, latestDraftDataRef.current);
      event.preventDefault();
      event.returnValue = "";
    };

    const handleDocumentClick = (event: MouseEvent) => {
      if (bypassLeaveGuardRef.current) return;
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return;

      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (nextUrl.origin !== window.location.origin) return;

      const currentPath = `${window.location.pathname}${window.location.search}`;
      const nextPath = `${nextUrl.pathname}${nextUrl.search}`;
      if (nextPath === currentPath) return;

      event.preventDefault();
      event.stopPropagation();
      setLeaveAction({ type: "navigate", href: `${nextPath}${nextUrl.hash}` });
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [isDirty, item.id]);

  function handleRestoreDraft() {
    if (!pendingDraft) return;
    const validPickupIds = new Set(pickupPoints.map((p) => p.id));
    const draft = pendingDraft.data;

    setTitle(draft.title);
    setCondition(draft.condition);
    setDescription(draft.description);
    setReplacementValueVnd(draft.replacementValueVnd);
    setDepositPercent(draft.depositPercent);
    setTiers(
      draft.tiers.length > 0
        ? draft.tiers
        : [{ minDays: "1", maxDays: "", pricePerDayVnd: "" }],
    );
    setPhotosText(draft.photosText);
    setAvailStart(draft.availStart);
    setAvailEnd(draft.availEnd);
    setBlockStart(draft.blockStart);
    setBlockEnd(draft.blockEnd);
    setSelectedPickupPointIds(
      draft.pickupPointIds.filter((id) => validPickupIds.has(id)),
    );
    setFieldErrors({});
    setError(null);
    setPendingDraft(null);
    hasAutosavedRef.current = true;
    setDraftStatusText("Đã khôi phục bản nháp.");
  }

  function handleDiscardDraft() {
    clearEditItemDraft(item.id);
    hasAutosavedRef.current = false;
    setPendingDraft(null);
    setDraftStatusText(null);
  }

  function handleTogglePanel() {
    if (open && isDirty) {
      setLeaveAction({ type: "close" });
      return;
    }
    setOpen((prev) => !prev);
    setFieldErrors({});
    setError(null);
    setSavedMessage(null);
  }

  function resetFormToBaseline() {
    const base = baselineRef.current;
    setTitle(base.title);
    setCondition(base.condition);
    setDescription(base.description);
    setReplacementValueVnd(base.replacementValueVnd);
    setDepositPercent(base.depositPercent);
    setTiers(base.tiers.map((tier) => ({ ...tier })));
    setPhotosText(base.photosText);
    setAvailStart("");
    setAvailEnd("");
    setBlockStart("");
    setBlockEnd("");
    setSelectedPickupPointIds([...base.pickupPointIds]);
  }

  function handleConfirmLeave() {
    if (!leaveAction) return;
    const action = leaveAction;
    if (action.type === "close") {
      const saved = isDirty
        ? saveEditItemDraft(item.id, latestDraftDataRef.current)
        : loadEditItemDraft(item.id);
      resetFormToBaseline();
      setPendingDraft(saved);
      setDraftStatusText(null);
      setLeaveAction(null);
      setOpen(false);
      setFieldErrors({});
      setError(null);
      setSavedMessage(null);
      return;
    }
    if (isDirty) {
      saveEditItemDraft(item.id, latestDraftDataRef.current);
    }
    setLeaveAction(null);
    bypassLeaveGuardRef.current = true;
    router.push(action.href);
  }

  function updateFieldErrors(next: FieldErrors) {
    setFieldErrors(next);
    if (Object.keys(fieldErrors).length > 0 && Object.keys(next).length === 0) {
      setError(null);
    }
  }

  function clearFieldErrors(...keys: string[]) {
    if (keys.every((key) => !(key in fieldErrors))) return;
    const next = { ...fieldErrors };
    for (const key of keys) {
      delete next[key];
    }
    updateFieldErrors(next);
  }

  function focusFirstInvalidField() {
    requestAnimationFrame(() => {
      const target = formRef.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]',
      );
      target?.focus();
      target?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    });
  }

  function togglePickupPoint(pointId: number) {
    setSelectedPickupPointIds((prev) =>
      prev.includes(pointId)
        ? prev.filter((id) => id !== pointId)
        : [...prev, pointId],
    );
    clearFieldErrors("pickupPointIds");
  }

  function updateTier(index: number, field: keyof RateTierRow, value: string) {
    setTiers((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
    const next: FieldErrors = {};
    for (const [key, msg] of Object.entries(fieldErrors)) {
      if (!key.startsWith("rateTiers")) {
        next[key] = msg;
      }
    }
    updateFieldErrors(next);
  }

  function addTier() {
    setTiers((prev) => [...prev, { minDays: "", maxDays: "", pricePerDayVnd: "" }]);
    clearFieldErrors("rateTiers");
  }

  function removeTier(index: number) {
    setTiers((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
    const next: FieldErrors = {};
    for (const [key, msg] of Object.entries(fieldErrors)) {
      if (!key.startsWith("rateTiers")) {
        next[key] = msg;
      }
    }
    updateFieldErrors(next);
  }

  function updateDatePair(
    kind: "avail" | "block",
    part: "start" | "end",
    value: string,
  ) {
    const startKey = kind === "avail" ? "availStart" : "blockStart";
    const endKey = kind === "avail" ? "availEnd" : "blockEnd";
    const nextStart = part === "start" ? value : kind === "avail" ? availStart : blockStart;
    const nextEnd = part === "end" ? value : kind === "avail" ? availEnd : blockEnd;

    if (kind === "avail") {
      if (part === "start") setAvailStart(value);
      else setAvailEnd(value);
    } else {
      if (part === "start") setBlockStart(value);
      else setBlockEnd(value);
    }

    const next = { ...fieldErrors };
    delete next[startKey];
    delete next[endKey];
    if (
      kind === "avail" &&
      next.blockStart ===
        "Khung ngày bảo trì không được trùng với khung ngày mở cho thuê."
    ) {
      delete next.blockStart;
    }
    if (nextStart && nextEnd && nextEnd < nextStart) {
      next[endKey] = "Ngày kết thúc không được trước ngày bắt đầu.";
    }
    updateFieldErrors(next);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavedMessage(null);

    const validationErrors = validateUpdateItemFields(
      {
        title,
        condition,
        description,
        replacementValueVnd,
        depositPercent,
        rateTiers: tiers,
        photosText,
        availStart,
        availEnd,
        blockStart,
        blockEnd,
        pickupPointIds: selectedPickupPointIds,
      },
      { requirePickupPoint: pickupPoints.length > 0, todayUtc },
    );

    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setError(summarizeFieldErrors(validationErrors));
      focusFirstInvalidField();
      return;
    }

    setFieldErrors({});
    setError(null);

    const photoUrls = photosText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const parsedTiers = tiers.map((tier) => ({
      minDays: Number(tier.minDays),
      maxDays: tier.maxDays.trim() === "" ? null : Number(tier.maxDays),
      pricePerDayVnd: Number(tier.pricePerDayVnd),
    }));

    const payload: Record<string, unknown> = {
      title,
      condition,
      description,
      replacementValueVnd: Number(replacementValueVnd),
      depositPercent: Number(depositPercent),
      rateTiers: parsedTiers,
      photos: photoUrls.map((url, index) => ({ url, isBaseline: index === 0 })),
    };

    if (availStart || availEnd) {
      payload.availabilityRanges = [{ startDate: availStart, endDate: availEnd }];
    }
    if (blockStart || blockEnd) {
      payload.blockedRanges = [{ startDate: blockStart, endDate: blockEnd }];
    }
    if (pickupPoints.length > 0) {
      payload.pickupPointIds = selectedPickupPointIds;
    }

    startTransition(async () => {
      try {
        const response = await fetch(`/api/items/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const body = (await response.json()) as ApiResponse<unknown>;
        if ("error" in body) {
          setError(body.error);
          return;
        }
        if (!response.ok) {
          setError("Không thể lưu thay đổi tin đăng. Vui lòng thử lại.");
          return;
        }

        baselineRef.current = {
          title,
          condition,
          description,
          replacementValueVnd,
          depositPercent,
          tiers: tiers.map((tier) => ({ ...tier })),
          photosText,
          availStart: "",
          availEnd: "",
          blockStart: "",
          blockEnd: "",
          pickupPointIds: [...selectedPickupPointIds],
        };
        clearEditItemDraft(item.id);
        hasAutosavedRef.current = false;
        setPendingDraft(null);
        setDraftStatusText(null);
        setAvailStart("");
        setAvailEnd("");
        setBlockStart("");
        setBlockEnd("");
        setSavedMessage("Đã lưu thay đổi tin đăng và lịch.");
        startTransition(() => router.refresh());
      } catch {
        setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="min-h-11 w-full sm:w-auto"
          onClick={handleTogglePanel}
        >
          {open ? "Đóng biểu mẫu chỉnh sửa" : "Chỉnh sửa tin & lịch"}
        </Button>
        {!open && pendingDraft && (
          <span
            role="status"
            className="text-xs font-medium text-[var(--color-status-warning)]"
          >
            Có bản nháp chưa lưu
          </span>
        )}
      </div>

      {open && (
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-4"
        >
          {pendingDraft && (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-xs text-[var(--color-text-main)]">
                Phát hiện bản nháp chỉnh sửa chưa lưu
                {formatDraftTime(pendingDraft.savedAt)
                  ? ` (lưu lúc ${formatDraftTime(pendingDraft.savedAt)})`
                  : ""}
                . Bạn muốn khôi phục không?
              </p>
              <div className="flex shrink-0 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDiscardDraft}
                >
                  Bỏ nháp
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleRestoreDraft}
                >
                  Khôi phục nháp
                </Button>
              </div>
            </div>
          )}
          {!pendingDraft && draftStatusText && (
            <p role="status" className="text-xs text-[var(--color-text-muted)]">
              {draftStatusText}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-[var(--color-status-error)]"
            >
              {error}
            </p>
          )}
          {savedMessage && (
            <p role="status" className="text-sm font-medium text-emerald-700">
              {savedMessage}
            </p>
          )}

          <Input
            label="Tiêu đề"
            name="title"
            error={fieldErrors.title}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              clearFieldErrors("title");
            }}
            required
          />

          <label className="block space-y-1 text-xs font-medium text-[var(--color-text-main)]">
            <span>Tình trạng thiết bị</span>
            <textarea
              name="condition"
              rows={2}
              aria-invalid={Boolean(fieldErrors.condition)}
              aria-describedby={
                fieldErrors.condition ? `${idPrefix}-condition-error` : undefined
              }
              value={condition}
              onChange={(e) => {
                setCondition(e.target.value);
                clearFieldErrors("condition");
              }}
              className={`block w-full rounded-lg border bg-white px-3 py-2 text-sm text-[var(--color-text-main)] ${
                fieldErrors.condition
                  ? "border-[var(--color-status-error)]"
                  : "border-[var(--color-border-control)]"
              }`}
            />
            {fieldErrors.condition && (
              <p
                id={`${idPrefix}-condition-error`}
                className="text-xs font-medium text-[var(--color-status-error)]"
              >
                {fieldErrors.condition}
              </p>
            )}
          </label>

          <label className="block space-y-1 text-xs font-medium text-[var(--color-text-main)]">
            <span>Mô tả chi tiết</span>
            <textarea
              name="description"
              rows={3}
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={
                fieldErrors.description
                  ? `${idPrefix}-description-error`
                  : undefined
              }
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                clearFieldErrors("description");
              }}
              className={`block w-full rounded-lg border bg-white px-3 py-2 text-sm text-[var(--color-text-main)] ${
                fieldErrors.description
                  ? "border-[var(--color-status-error)]"
                  : "border-[var(--color-border-control)]"
              }`}
            />
            {fieldErrors.description && (
              <p
                id={`${idPrefix}-description-error`}
                className="text-xs font-medium text-[var(--color-status-error)]"
              >
                {fieldErrors.description}
              </p>
            )}
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Giá trị thay thế (₫)"
              name="replacementValueVnd"
              type="number"
              min={1}
              step={1}
              error={fieldErrors.replacementValueVnd}
              value={replacementValueVnd}
              onChange={(e) => {
                setReplacementValueVnd(e.target.value);
                clearFieldErrors("replacementValueVnd");
              }}
            />
            <Input
              label="Mức cọc (%)"
              name="depositPercent"
              type="number"
              min={20}
              max={50}
              step={1}
              helperText="20%–50% giá trị thay thế, không vượt trần hệ thống"
              error={fieldErrors.depositPercent}
              value={depositPercent}
              onChange={(e) => {
                setDepositPercent(e.target.value);
                clearFieldErrors("depositPercent");
              }}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--color-text-main)]">
                Bậc giá thuê theo ngày (₫)
              </span>
              <Button type="button" variant="outline" size="sm" onClick={addTier}>
                + Thêm bậc giá
              </Button>
            </div>
            {fieldErrors.rateTiers && (
              <p className="text-xs font-medium text-[var(--color-status-error)]">
                {fieldErrors.rateTiers}
              </p>
            )}
            {tiers.map((tier, index) => {
              const minDaysDisplay = tier.minDays.trim() || "1";
              return (
                <div key={index} className="space-y-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]/50 p-2.5">
                  <div className="grid grid-cols-3 items-start gap-2">
                    <Input
                      label="Số ngày tối thiểu"
                      type="number"
                      min={1}
                      placeholder="1"
                      error={fieldErrors[`rateTiers.${index}.minDays`]}
                      value={tier.minDays}
                      onChange={(e) => updateTier(index, "minDays", e.target.value)}
                    />
                    <Input
                      label="Số ngày tối đa"
                      type="number"
                      min={1}
                      placeholder="Không giới hạn"
                      error={fieldErrors[`rateTiers.${index}.maxDays`]}
                      value={tier.maxDays}
                      onChange={(e) => updateTier(index, "maxDays", e.target.value)}
                    />
                    <div className="flex items-start gap-1">
                      <Input
                        label="Giá thuê/ngày (₫)"
                        type="number"
                        min={1}
                        error={fieldErrors[`rateTiers.${index}.pricePerDayVnd`]}
                        value={tier.pricePerDayVnd}
                        onChange={(e) => updateTier(index, "pricePerDayVnd", e.target.value)}
                      />
                      {tiers.length > 1 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="mt-6"
                          onClick={() => removeTier(index)}
                        >
                          Xóa
                        </Button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Thuê từ {minDaysDisplay} ngày thì áp giá này.
                  </p>
                </div>
              );
            })}
          </div>

          <label className="block space-y-1 text-xs font-medium text-[var(--color-text-main)]">
            <span>Danh sách URL ảnh (1–10 ảnh, mỗi dòng 1 URL)</span>
            <textarea
              name="photos"
              rows={3}
              aria-invalid={Boolean(fieldErrors.photos)}
              aria-describedby={
                fieldErrors.photos ? `${idPrefix}-photos-error` : undefined
              }
              value={photosText}
              onChange={(e) => {
                setPhotosText(e.target.value);
                clearFieldErrors("photos");
              }}
              className={`block w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs text-[var(--color-text-main)] ${
                fieldErrors.photos
                  ? "border-[var(--color-status-error)]"
                  : "border-[var(--color-border-control)]"
              }`}
            />
            {fieldErrors.photos && (
              <p
                id={`${idPrefix}-photos-error`}
                className="text-xs font-medium text-[var(--color-status-error)]"
              >
                {fieldErrors.photos}
              </p>
            )}
          </label>

          <div className="space-y-3 border-t border-[var(--color-border-subtle)] pt-3">
            <p className="text-xs font-semibold text-[var(--color-text-main)]">
              Quản lý lịch cho thuê & bảo trì (không sửa được ngày đã đặt)
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Mở ngày cho thuê — Từ ngày"
                name="availStart"
                type="date"
                min={todayUtc}
                error={fieldErrors.availStart}
                value={availStart}
                onChange={(e) => updateDatePair("avail", "start", e.target.value)}
              />
              <Input
                label="Mở ngày cho thuê — Đến ngày"
                name="availEnd"
                type="date"
                min={availStart || todayUtc}
                error={fieldErrors.availEnd}
                value={availEnd}
                onChange={(e) => updateDatePair("avail", "end", e.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Đóng lịch bảo trì — Từ ngày"
                name="blockStart"
                type="date"
                min={todayUtc}
                error={fieldErrors.blockStart}
                value={blockStart}
                onChange={(e) => updateDatePair("block", "start", e.target.value)}
              />
              <Input
                label="Đóng lịch bảo trì — Đến ngày"
                name="blockEnd"
                type="date"
                min={blockStart || todayUtc}
                error={fieldErrors.blockEnd}
                value={blockEnd}
                onChange={(e) => updateDatePair("block", "end", e.target.value)}
              />
            </div>
          </div>

          {pickupPoints.length > 0 && (
            <fieldset
              aria-describedby={
                fieldErrors.pickupPointIds
                  ? `${idPrefix}-pickup-points-error`
                  : undefined
              }
              className={`space-y-2 rounded-lg border bg-white p-3 ${
                fieldErrors.pickupPointIds
                  ? "border-[var(--color-status-error)]"
                  : "border-[var(--color-border-subtle)]"
              }`}
            >
              <legend className="px-1 text-xs font-semibold text-[var(--color-text-main)]">
                Điểm nhận đồ công khai
              </legend>
              <div className="space-y-1.5">
                {pickupPoints.map((point) => (
                  <label
                    key={point.id}
                    className="flex cursor-pointer items-start gap-2 text-xs text-[var(--color-text-main)]"
                  >
                    <input
                      type="checkbox"
                      aria-invalid={Boolean(fieldErrors.pickupPointIds)}
                      aria-describedby={
                        fieldErrors.pickupPointIds
                          ? `${idPrefix}-pickup-points-error`
                          : undefined
                      }
                      checked={selectedPickupPointIds.includes(point.id)}
                      onChange={() => togglePickupPoint(point.id)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-medium">{point.name}</span>{" "}
                      <span className="text-[var(--color-text-muted)]">
                        — {point.publicAddress} ({point.district}, {point.city})
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {fieldErrors.pickupPointIds && (
                <p
                  id={`${idPrefix}-pickup-points-error`}
                  className="text-xs font-medium text-[var(--color-status-error)]"
                >
                  {fieldErrors.pickupPointIds}
                </p>
              )}
            </fieldset>
          )}

          <Button type="submit" size="sm" isLoading={busy} className="min-h-11">
            Lưu thay đổi
          </Button>
        </form>
      )}
      <ConfirmLeaveDialog
        open={leaveAction !== null}
        leaveLabel={
          leaveAction?.type === "close" ? "Đóng biểu mẫu" : "Rời khỏi trang"
        }
        onStay={() => setLeaveAction(null)}
        onLeave={handleConfirmLeave}
      />
    </div>
  );
}
