"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  useToast,
} from "@/components/ui";
import { ConfirmLeaveDialog } from "@/features/items/ConfirmLeaveDialog";
import {
  clearCreateItemDraft,
  DRAFT_AUTOSAVE_DEBOUNCE_MS,
  formatDraftTime,
  isCreateItemDraftDirty,
  loadCreateItemDraft,
  saveCreateItemDraft,
  type CreateItemDraftData,
  type StoredDraft,
} from "@/features/items/item-draft";
import type { ApiResponse } from "@/lib/api-response";
import {
  getTodayUtcDateString,
  MAX_ITEM_PHOTOS,
  MIN_ITEM_PHOTOS,
  parseCreateItemInput,
  summarizeFieldErrors,
  validateCreateItemFields,
  type CreateItemInput,
  type FieldErrors,
} from "@/lib/validation/item";
import { AppError } from "@/server/errors";

export interface CategoryOption {
  readonly id: number;
  readonly name: string;
}

export interface PickupPointOption {
  readonly id: number;
  readonly name: string;
  readonly publicAddress: string;
  readonly district: string;
  readonly city: string;
}

interface AvailabilityRangeField {
  startDate: string;
  endDate: string;
}

function formatUtcOffsetDate(offsetDays: number): string {
  const now = new Date();
  const d = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays),
  );
  return d.toISOString().slice(0, 10);
}

export function CreateItemForm({
  categories,
  pickupPoints = [],
}: {
  readonly categories: readonly CategoryOption[];
  readonly pickupPoints?: readonly PickupPointOption[];
}) {
  const router = useRouter();
  const { success } = useToast();

  const [initialDraft] = useState<CreateItemDraftData>(() => ({
    title: "",
    categoryId: categories[0] ? String(categories[0].id) : "",
    description: "",
    condition: "",
    pricePerDayVnd: "",
    replacementValueVnd: "",
    depositPercent: "30",
    photoUrls: [""],
    availabilityRanges: [
      { startDate: formatUtcOffsetDate(0), endDate: formatUtcOffsetDate(6) },
    ],
    pickupPointIds: pickupPoints[0] ? [pickupPoints[0].id] : [],
  }));

  const [title, setTitle] = useState(initialDraft.title);
  const [categoryId, setCategoryId] = useState(initialDraft.categoryId);
  const [description, setDescription] = useState(initialDraft.description);
  const [condition, setCondition] = useState(initialDraft.condition);
  const [pricePerDayVnd, setPricePerDayVnd] = useState(initialDraft.pricePerDayVnd);
  const [replacementValueVnd, setReplacementValueVnd] = useState(
    initialDraft.replacementValueVnd,
  );
  const [depositPercent, setDepositPercent] = useState(initialDraft.depositPercent);
  const [photoUrls, setPhotoUrls] = useState<string[]>(initialDraft.photoUrls);
  const [availabilityRanges, setAvailabilityRanges] = useState<
    AvailabilityRangeField[]
  >(initialDraft.availabilityRanges);
  const [selectedPickupPointIds, setSelectedPickupPointIds] = useState<number[]>(
    initialDraft.pickupPointIds,
  );

  const [pendingDraft, setPendingDraft] =
    useState<StoredDraft<CreateItemDraftData> | null>(null);
  const [draftStatusText, setDraftStatusText] = useState<string | null>(null);
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const bypassLeaveGuardRef = useRef(false);
  const hasAutosavedRef = useRef(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const todayUtc = getTodayUtcDateString();

  const currentDraftData = useMemo<CreateItemDraftData>(
    () => ({
      title,
      categoryId,
      description,
      condition,
      pricePerDayVnd,
      replacementValueVnd,
      depositPercent,
      photoUrls,
      availabilityRanges,
      pickupPointIds: selectedPickupPointIds,
    }),
    [
      title,
      categoryId,
      description,
      condition,
      pricePerDayVnd,
      replacementValueVnd,
      depositPercent,
      photoUrls,
      availabilityRanges,
      selectedPickupPointIds,
    ],
  );
  const latestDraftDataRef = useRef<CreateItemDraftData>(currentDraftData);
  latestDraftDataRef.current = currentDraftData;
  const isDirty = isCreateItemDraftDirty(currentDraftData, initialDraft);

  useEffect(() => {
    const saved = loadCreateItemDraft();
    if (saved && isCreateItemDraftDirty(saved.data, initialDraft)) {
      setPendingDraft(saved);
    }
  }, [initialDraft]);

  useEffect(() => {
    if (bypassLeaveGuardRef.current) return;
    if (isDirty) {
      if (pendingDraft) {
        setPendingDraft(null);
      }
      const timer = window.setTimeout(() => {
        const saved = saveCreateItemDraft(currentDraftData);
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
      clearCreateItemDraft();
      hasAutosavedRef.current = false;
      setDraftStatusText(null);
    }
  }, [currentDraftData, isDirty, pendingDraft]);

  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassLeaveGuardRef.current) return;
      saveCreateItemDraft(latestDraftDataRef.current);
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
      setLeaveTarget(`${nextPath}${nextUrl.hash}`);
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [isDirty]);

  const handleRestoreDraft = () => {
    if (!pendingDraft) return;
    const validCategoryIds = new Set(categories.map((c) => String(c.id)));
    const validPickupIds = new Set(pickupPoints.map((p) => p.id));
    const draft = pendingDraft.data;

    setTitle(draft.title);
    setCategoryId(
      validCategoryIds.has(draft.categoryId)
        ? draft.categoryId
        : initialDraft.categoryId,
    );
    setDescription(draft.description);
    setCondition(draft.condition);
    setPricePerDayVnd(draft.pricePerDayVnd);
    setReplacementValueVnd(draft.replacementValueVnd);
    setDepositPercent(draft.depositPercent);
    setPhotoUrls(
      draft.photoUrls.length > 0
        ? draft.photoUrls.slice(0, MAX_ITEM_PHOTOS)
        : [""],
    );
    setAvailabilityRanges(
      draft.availabilityRanges.length > 0
        ? draft.availabilityRanges
        : initialDraft.availabilityRanges,
    );
    setSelectedPickupPointIds(
      draft.pickupPointIds.filter((id) => validPickupIds.has(id)),
    );
    setFieldErrors({});
    setErrorMessage(null);
    setPendingDraft(null);
    hasAutosavedRef.current = true;
    setDraftStatusText("Đã khôi phục bản nháp.");
  };

  const handleDiscardDraft = () => {
    clearCreateItemDraft();
    hasAutosavedRef.current = false;
    setPendingDraft(null);
    setDraftStatusText(null);
  };

  const handleCancelClick = () => {
    if (isDirty) {
      setLeaveTarget("/my-items");
      return;
    }
    router.push("/my-items");
  };

  const handleConfirmLeave = () => {
    if (!leaveTarget) return;
    const target = leaveTarget;
    if (isDirty) {
      saveCreateItemDraft(latestDraftDataRef.current);
    }
    bypassLeaveGuardRef.current = true;
    setLeaveTarget(null);
    router.push(target);
  };

  const updateFieldErrors = (next: FieldErrors) => {
    setFieldErrors(next);
    if (Object.keys(fieldErrors).length > 0 && Object.keys(next).length === 0) {
      setErrorMessage(null);
    }
  };

  const clearFieldErrors = (...keys: string[]) => {
    if (keys.every((key) => !(key in fieldErrors))) return;
    const next = { ...fieldErrors };
    for (const key of keys) {
      delete next[key];
    }
    updateFieldErrors(next);
  };

  const focusFirstInvalidField = () => {
    requestAnimationFrame(() => {
      const target = formRef.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]',
      );
      target?.focus();
      target?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    });
  };

  const handlePhotoChange = (index: number, value: string) => {
    setPhotoUrls((prev) => prev.map((item, i) => (i === index ? value : item)));
    clearFieldErrors(`photoUrls.${index}`, "photoUrls");
  };

  const handleAddPhoto = () => {
    if (photoUrls.length >= MAX_ITEM_PHOTOS) return;
    setPhotoUrls((prev) => [...prev, ""]);
    clearFieldErrors("photoUrls");
  };

  const handleRemovePhoto = (index: number) => {
    if (photoUrls.length <= MIN_ITEM_PHOTOS) return;
    setPhotoUrls((prev) => prev.filter((_, i) => i !== index));
    const next: FieldErrors = {};
    for (const [key, msg] of Object.entries(fieldErrors)) {
      if (!key.startsWith("photoUrls")) {
        next[key] = msg;
      }
    }
    updateFieldErrors(next);
  };

  const handleRangeChange = (
    index: number,
    field: keyof AvailabilityRangeField,
    value: string,
  ) => {
    const nextRanges = availabilityRanges.map((range, i) =>
      i === index ? { ...range, [field]: value } : range,
    );
    setAvailabilityRanges(nextRanges);

    const updatedRange = nextRanges[index];
    const next: FieldErrors = {};
    for (const [key, msg] of Object.entries(fieldErrors)) {
      if (!key.startsWith("availabilityRanges")) {
        next[key] = msg;
      }
    }
    if (
      updatedRange.startDate &&
      updatedRange.endDate &&
      updatedRange.endDate < updatedRange.startDate
    ) {
      next[`availabilityRanges.${index}.endDate`] =
        "Ngày kết thúc không được trước ngày bắt đầu.";
    }
    updateFieldErrors(next);
  };

  const handleAddRange = () => {
    setAvailabilityRanges((prev) => [...prev, { startDate: "", endDate: "" }]);
    clearFieldErrors("availabilityRanges");
  };

  const handleRemoveRange = (index: number) => {
    if (availabilityRanges.length <= 1) return;
    setAvailabilityRanges((prev) => prev.filter((_, i) => i !== index));
    const next: FieldErrors = {};
    for (const [key, msg] of Object.entries(fieldErrors)) {
      if (!key.startsWith("availabilityRanges")) {
        next[key] = msg;
      }
    }
    updateFieldErrors(next);
  };

  const handleTogglePickupPoint = (pointId: number) => {
    setSelectedPickupPointIds((prev) =>
      prev.includes(pointId)
        ? prev.filter((id) => id !== pointId)
        : [...prev, pointId],
    );
    clearFieldErrors("pickupPointIds");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;

    const validationErrors = validateCreateItemFields(
      {
        title,
        categoryId,
        description,
        condition,
        pricePerDayVnd,
        replacementValueVnd,
        depositPercent,
        photoUrls,
        availabilityRanges,
        pickupPointIds: selectedPickupPointIds,
      },
      { requirePickupPoint: pickupPoints.length > 0, todayUtc },
    );

    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setErrorMessage(summarizeFieldErrors(validationErrors));
      focusFirstInvalidField();
      return;
    }

    setFieldErrors({});
    setErrorMessage(null);
    submittingRef.current = true;
    setSubmitting(true);
    let succeeded = false;

    try {
      const cleanedPhotos = photoUrls
        .map((url) => url.trim())
        .filter((url) => url.length > 0);

      const requestBody = {
        title,
        categoryId: Number(categoryId),
        description,
        condition,
        pricePerDayVnd:
          pricePerDayVnd.trim() === "" ? "" : Number(pricePerDayVnd),
        replacementValueVnd:
          replacementValueVnd.trim() === ""
            ? ""
            : Number(replacementValueVnd),
        depositPercent:
          depositPercent.trim() === "" ? "" : Number(depositPercent),
        photoUrls: cleanedPhotos,
        availabilityRanges,
        ...(selectedPickupPointIds.length > 0
          ? { pickupPointIds: selectedPickupPointIds }
          : {}),
      };

      let validatedBody: CreateItemInput;
      try {
        validatedBody = parseCreateItemInput(requestBody);
      } catch (error) {
        setErrorMessage(
          error instanceof AppError
            ? error.message
            : "Vui lòng kiểm tra lại thông tin tin đăng.",
        );
        return;
      }

      const response = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validatedBody),
      });

      const payload = (await response.json()) as ApiResponse<{ id: number }>;
      if (!response.ok || "error" in payload) {
        const message =
          "error" in payload
            ? payload.error
            : "Không thể đăng tin lúc này. Vui lòng thử lại.";
        setErrorMessage(message);
        return;
      }

      succeeded = true;
      bypassLeaveGuardRef.current = true;
      clearCreateItemDraft();
      hasAutosavedRef.current = false;
      setDraftStatusText(null);
      success(
        "Thiết bị của bạn đã được công khai trên GearLoop.",
        "Đăng tin thành công",
      );
      router.push("/my-items");
      router.refresh();
    } catch {
      setErrorMessage("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      if (!succeeded) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  return (
    <Card className="mx-auto max-w-3xl">
      <CardHeader>
        <CardTitle>Thông tin đăng thuê</CardTitle>
        <p className="text-sm leading-relaxed text-[var(--color-text-muted)]">
          Điền đầy đủ thông tin thiết bị, mức giá, tỷ lệ cọc (20%–50%) và các
          khung ngày rảnh để người thuê đặt lịch.
        </p>
      </CardHeader>
      <CardContent>
        {pendingDraft && (
          <div
            role="status"
            className="mb-5 flex flex-col gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-[var(--color-text-main)]">
              Phát hiện bản nháp chưa hoàn tất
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
          <p
            role="status"
            className="mb-4 text-xs text-[var(--color-text-muted)]"
          >
            {draftStatusText}
          </p>
        )}
        <form ref={formRef} onSubmit={handleSubmit} className="space-y-6" noValidate>
          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {errorMessage}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="title"
              name="title"
              label="Tiêu đề thiết bị"
              placeholder="Ví dụ: Sony A7 III + Lens 24-70mm"
              required
              fullWidth
              error={fieldErrors.title}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                clearFieldErrors("title");
              }}
            />
            <Select
              id="categoryId"
              name="categoryId"
              label="Danh mục"
              required
              fullWidth
              error={fieldErrors.categoryId}
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                clearFieldErrors("categoryId");
              }}
              options={categories.map((c) => ({ label: c.name, value: c.id }))}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="description"
              className="text-xs font-semibold text-[var(--color-text-main)]"
            >
              Mô tả chi tiết{" "}
              <span aria-hidden="true" className="text-red-600">*</span>
            </label>
            <textarea
              id="description"
              name="description"
              rows={4}
              required
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={fieldErrors.description ? "description-error" : undefined}
              placeholder="Mô tả chi tiết thiết bị, thông số và phụ kiện đi kèm..."
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                clearFieldErrors("description");
              }}
              className={`w-full rounded-lg border bg-[var(--color-bg-surface)] px-3 py-2.5 text-sm leading-relaxed text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 ${
                fieldErrors.description
                  ? "border-[var(--color-status-error)] focus-visible:outline-[var(--color-status-error)]"
                  : "border-[var(--color-border-subtle)] focus:border-[var(--color-brand-hover)] focus-visible:outline-[var(--color-brand-primary)]"
              }`}
            />
            {fieldErrors.description && (
              <p
                id="description-error"
                className="text-xs font-medium text-[var(--color-status-error)]"
              >
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="condition"
              className="text-xs font-semibold text-[var(--color-text-main)]"
            >
              Tình trạng thiết bị{" "}
              <span aria-hidden="true" className="text-red-600">*</span>
            </label>
            <textarea
              id="condition"
              name="condition"
              rows={3}
              required
              aria-invalid={Boolean(fieldErrors.condition)}
              aria-describedby={fieldErrors.condition ? "condition-error" : undefined}
              placeholder="Ví dụ: Mới 98%, cảm biến sạch, màn hình không trầy, hoạt động ổn định..."
              value={condition}
              onChange={(e) => {
                setCondition(e.target.value);
                clearFieldErrors("condition");
              }}
              className={`w-full rounded-lg border bg-[var(--color-bg-surface)] px-3 py-2.5 text-sm leading-relaxed text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 ${
                fieldErrors.condition
                  ? "border-[var(--color-status-error)] focus-visible:outline-[var(--color-status-error)]"
                  : "border-[var(--color-border-subtle)] focus:border-[var(--color-brand-hover)] focus-visible:outline-[var(--color-brand-primary)]"
              }`}
            />
            {fieldErrors.condition && (
              <p
                id="condition-error"
                className="text-xs font-medium text-[var(--color-status-error)]"
              >
                {fieldErrors.condition}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              id="pricePerDayVnd"
              name="pricePerDayVnd"
              type="number"
              min={1}
              step={1000}
              label="Giá thuê / ngày (VND)"
              placeholder="350000"
              required
              fullWidth
              error={fieldErrors.pricePerDayVnd}
              value={pricePerDayVnd}
              onChange={(e) => {
                setPricePerDayVnd(e.target.value);
                clearFieldErrors("pricePerDayVnd");
              }}
            />
            <Input
              id="replacementValueVnd"
              name="replacementValueVnd"
              type="number"
              min={1}
              step={10000}
              label="Giá trị thay thế (VND)"
              placeholder="32000000"
              required
              fullWidth
              error={fieldErrors.replacementValueVnd}
              value={replacementValueVnd}
              onChange={(e) => {
                setReplacementValueVnd(e.target.value);
                clearFieldErrors("replacementValueVnd");
              }}
            />
            <Input
              id="depositPercent"
              name="depositPercent"
              type="number"
              min={20}
              max={50}
              label="Mức cọc (%)"
              helperText="Từ 20% đến 50% giá trị thay thế"
              required
              fullWidth
              error={fieldErrors.depositPercent}
              value={depositPercent}
              onChange={(e) => {
                setDepositPercent(e.target.value);
                clearFieldErrors("depositPercent");
              }}
            />
          </div>

          <div
            role="group"
            aria-labelledby="photo-urls-label"
            className="space-y-3 border-t border-[var(--color-border-subtle)] pt-6"
          >
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <span id="photo-urls-label" className="text-sm font-semibold text-[var(--color-text-main)]">
                  Ảnh thiết bị (URL, từ {MIN_ITEM_PHOTOS} đến {MAX_ITEM_PHOTOS} ảnh){" "}
                  <span aria-hidden="true" className="text-red-600">*</span>
                </span>
                <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
                  Nhập đường dẫn URL ảnh công khai (http://, https:// hoặc /...). Tin đăng không
                  bắt buộc tải tệp lên và không dùng đường dẫn ảnh bằng chứng bàn giao (/api/uploads/...).
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddPhoto}
                disabled={photoUrls.length >= MAX_ITEM_PHOTOS}
              >
                Thêm URL ảnh
              </Button>
            </div>
            {fieldErrors.photoUrls && (
              <p
                id="photo-urls-error"
                className="text-xs font-medium text-[var(--color-status-error)]"
              >
                {fieldErrors.photoUrls}
              </p>
            )}
            <div className="space-y-2">
              {photoUrls.map((url, index) => (
                <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <Input
                    id={`photo-url-${index}`}
                    aria-label={`URL ảnh ${index + 1}`}
                    placeholder="https://... hoặc /images/camera.jpg"
                    fullWidth
                    error={fieldErrors[`photoUrls.${index}`]}
                    value={url}
                    onChange={(e) => handlePhotoChange(index, e.target.value)}
                  />
                  {photoUrls.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-1 shrink-0 text-red-700"
                      onClick={() => handleRemovePhoto(index)}
                    >
                      Xóa
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div
            role="group"
            aria-labelledby="availability-ranges-label"
            className="space-y-3 border-t border-[var(--color-border-subtle)] pt-6"
          >
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <span id="availability-ranges-label" className="text-sm font-semibold text-[var(--color-text-main)]">
                Khung ngày rảnh <span aria-hidden="true" className="text-red-600">*</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddRange}
              >
                Thêm khung ngày
              </Button>
            </div>
            {fieldErrors.availabilityRanges && (
              <p
                id="availability-ranges-error"
                className="text-xs font-medium text-[var(--color-status-error)]"
              >
                {fieldErrors.availabilityRanges}
              </p>
            )}
            <div className="space-y-3">
              {availabilityRanges.map((range, index) => (
                <div
                  key={index}
                  className="grid items-start gap-3 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <Input
                    type="date"
                    label={`Từ ngày (khung ${index + 1})`}
                    min={todayUtc}
                    fullWidth
                    error={fieldErrors[`availabilityRanges.${index}.startDate`]}
                    value={range.startDate}
                    onChange={(e) =>
                      handleRangeChange(index, "startDate", e.target.value)
                    }
                  />
                  <Input
                    type="date"
                    label={`Đến ngày (khung ${index + 1})`}
                    min={range.startDate || todayUtc}
                    fullWidth
                    error={fieldErrors[`availabilityRanges.${index}.endDate`]}
                    value={range.endDate}
                    onChange={(e) =>
                      handleRangeChange(index, "endDate", e.target.value)
                    }
                  />
                  {availabilityRanges.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-red-700 sm:mt-6"
                      onClick={() => handleRemoveRange(index)}
                    >
                      Xóa
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {pickupPoints.length > 0 && (
            <fieldset
              aria-describedby={
                fieldErrors.pickupPointIds ? "pickup-points-error" : undefined
              }
              className="space-y-3 border-t border-[var(--color-border-subtle)] pt-6"
            >
              <legend className="text-sm font-semibold text-[var(--color-text-main)]">
                Điểm nhận đồ công khai{" "}
                <span aria-hidden="true" className="text-red-600">*</span>
              </legend>
              <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
                Chọn ít nhất một điểm công khai đã được hệ thống kiểm duyệt để người thuê chọn khi đặt lịch.
              </p>
              <div className="space-y-2">
                {pickupPoints.map((point) => (
                  <label
                    key={point.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border bg-[var(--color-bg-surface)] px-3 py-2.5 text-sm text-[var(--color-text-main)] ${
                      fieldErrors.pickupPointIds
                        ? "border-[var(--color-status-error)]"
                        : "border-[var(--color-border-subtle)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      name="pickupPointIds"
                      value={String(point.id)}
                      aria-invalid={Boolean(fieldErrors.pickupPointIds)}
                      aria-describedby={
                        fieldErrors.pickupPointIds
                          ? "pickup-points-error"
                          : undefined
                      }
                      checked={selectedPickupPointIds.includes(point.id)}
                      onChange={() => handleTogglePickupPoint(point.id)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-semibold">{point.name}</span>
                      <span className="block text-xs text-[var(--color-text-muted)]">
                        {point.publicAddress} ({point.district}, {point.city})
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {fieldErrors.pickupPointIds && (
                <p
                  id="pickup-points-error"
                  className="text-xs font-medium text-[var(--color-status-error)]"
                >
                  {fieldErrors.pickupPointIds}
                </p>
              )}
            </fieldset>
          )}

          <div className="flex flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-6 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={handleCancelClick}
            >
              Hủy
            </Button>
            <Button type="submit" className="w-full sm:w-auto" isLoading={submitting}>
              {submitting ? "Đang đăng tin..." : "Xuất bản tin"}
            </Button>
          </div>
        </form>
      </CardContent>
      <ConfirmLeaveDialog
        open={leaveTarget !== null}
        onStay={() => setLeaveTarget(null)}
        onLeave={handleConfirmLeave}
      />
    </Card>
  );
}
