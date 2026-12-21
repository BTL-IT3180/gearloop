"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  useToast,
} from "@/components/ui";
import { errorMessage as catalogErrorMessage } from "@/lib/error-catalog";
import {
  ALLOWED_CONDITION_PHOTO_MIME_TYPES,
  getCapturedAtError,
  isValidConditionPhotoUrl,
  MAX_CONDITION_PHOTO_BYTES,
  validateConditionReportDraft,
  type ConditionReportDraftValidation,
} from "@/lib/validation/condition-report";
import type {
  BookingHandoverDetailView,
  ChecklistTemplateItemView,
} from "@/server/services/condition-report.service";

interface EntryDraft {
  state: "OK" | "NOT_OK" | "";
  note: string;
  photoUrl: string;
  uploadedFileName: string | null;
  uploading: boolean;
  uploadError: string | null;
}

function createEmptyEntryDraft(): EntryDraft {
  return {
    state: "",
    note: "",
    photoUrl: "",
    uploadedFileName: null,
    uploading: false,
    uploadError: null,
  };
}

function toLocalDateTimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIsoTimestamp(localValue: string): string {
  const trimmed = localValue.trim();
  if (!trimmed) return "";
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  return parsed.toISOString();
}

/** Chỉ xem trước ảnh do hệ thống lưu (#281); không tải URL ngoài vào trình duyệt. */
function safePreviewUrl(value: string): string | null {
  const trimmed = value.trim();
  return trimmed && isValidConditionPhotoUrl(trimmed) ? trimmed : null;
}

export function ConditionReportForm({
  bookingId,
  phase,
  itemTitle,
  checklistTemplate,
}: {
  readonly bookingId: number;
  readonly phase: "PICKUP" | "RETURN";
  readonly itemTitle: string;
  readonly checklistTemplate: readonly ChecklistTemplateItemView[];
}) {
  const router = useRouter();
  const { success } = useToast();
  const isPickup = phase === "PICKUP";

  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const idempotencyKeyRef = useRef<string | null>(null);

  const [otcCode, setOtcCode] = useState("");
  const [capturedAt, setCapturedAt] = useState("");
  const [overallNote, setOverallNote] = useState("");
  const [drafts, setDrafts] = useState<Record<number, EntryDraft>>(() => {
    const initial: Record<number, EntryDraft> = {};
    for (const item of checklistTemplate) {
      initial[item.id] = createEmptyEntryDraft();
    }
    return initial;
  });
  const [validation, setValidation] =
    useState<ConditionReportDraftValidation | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    setCapturedAt((prev) => prev || toLocalDateTimeValue(new Date()));
  }, []);

  const attachedPhotoCount = checklistTemplate.filter((item) => {
    const url = drafts[item.id]?.photoUrl.trim() ?? "";
    return url.length > 0;
  }).length;

  function resetIdempotencyKey() {
    idempotencyKeyRef.current = null;
  }

  function getOrCreateIdempotencyKey(): string {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${bookingId}-${phase}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    return idempotencyKeyRef.current;
  }

  function updateDraft(
    checklistItemId: number,
    updater: (prev: EntryDraft) => EntryDraft,
  ) {
    resetIdempotencyKey();
    setDrafts((prev) => {
      const current = prev[checklistItemId] ?? createEmptyEntryDraft();
      return {
        ...prev,
        [checklistItemId]: updater(current),
      };
    });
  }

  function clearFileInputElement(checklistItemId: number) {
    const inputEl = fileInputRefs.current[checklistItemId];
    if (inputEl) {
      inputEl.value = "";
    }
  }

  function clearEntryValidationField(
    checklistItemId: number,
    field: "state" | "note" | "photoUrl",
  ) {
    setValidation((prev) => {
      if (!prev) return prev;
      const currentEntryError = prev.entryErrors[checklistItemId];
      const nextEntryErrors = { ...prev.entryErrors };
      if (currentEntryError) {
        const updatedEntry = { ...currentEntryError };
        delete updatedEntry[field];
        if (!updatedEntry.state && !updatedEntry.note && !updatedEntry.photoUrl) {
          delete nextEntryErrors[checklistItemId];
        } else {
          nextEntryErrors[checklistItemId] = updatedEntry;
        }
      }
      return {
        ...prev,
        photosError: field === "photoUrl" ? undefined : prev.photosError,
        entryErrors: nextEntryErrors,
      };
    });
  }

  async function handleFileUpload(checklistItemId: number, file: File | null) {
    if (!file) return;

    setErrorMessage(null);
    const isoTimestamp = toIsoTimestamp(capturedAt);
    const capturedAtError = getCapturedAtError(isoTimestamp);
    if (capturedAtError) {
      clearFileInputElement(checklistItemId);
      setValidation((prev) => ({
        valid: false,
        capturedAtError,
        overallNoteError: prev?.overallNoteError,
        photosError: prev?.photosError,
        entryErrors: prev?.entryErrors ?? {},
        summaryMessages: prev?.summaryMessages ?? [],
      }));
      updateDraft(checklistItemId, (prev) => ({
        ...prev,
        uploading: false,
        uploadError: capturedAtError,
      }));
      return;
    }

    if (file.size <= 0) {
      clearFileInputElement(checklistItemId);
      updateDraft(checklistItemId, (prev) => ({
        ...prev,
        uploading: false,
        uploadError: "Tệp ảnh rỗng, vui lòng chọn ảnh khác.",
      }));
      return;
    }

    if (file.size > MAX_CONDITION_PHOTO_BYTES) {
      clearFileInputElement(checklistItemId);
      updateDraft(checklistItemId, (prev) => ({
        ...prev,
        uploading: false,
        uploadError: "Ảnh vượt quá dung lượng tối đa 5MB.",
      }));
      return;
    }

    const normalizedType = file.type.trim().toLowerCase();
    if (
      !(ALLOWED_CONDITION_PHOTO_MIME_TYPES as readonly string[]).includes(
        normalizedType,
      )
    ) {
      clearFileInputElement(checklistItemId);
      updateDraft(checklistItemId, (prev) => ({
        ...prev,
        uploading: false,
        uploadError: "Chỉ chấp nhận ảnh định dạng JPG hoặc PNG.",
      }));
      return;
    }

    updateDraft(checklistItemId, (prev) => ({
      ...prev,
      uploading: true,
      uploadError: null,
    }));

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bookingId", String(bookingId));
      formData.append("phase", phase);
      formData.append("capturedAt", isoTimestamp);

      const response = await fetch("/api/uploads/condition-photos", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as {
        data?: { url: string; capturedAt: string };
        error?: string;
      };

      if (!response.ok || !payload.data) {
        clearFileInputElement(checklistItemId);
        updateDraft(checklistItemId, (prev) => ({
          ...prev,
          uploading: false,
          uploadError:
            payload.error ?? "Không thể tải ảnh hợp lệ (JPG/PNG ≤ 5MB).",
        }));
        return;
      }

      clearEntryValidationField(checklistItemId, "photoUrl");
      updateDraft(checklistItemId, (prev) => ({
        ...prev,
        uploading: false,
        uploadError: null,
        photoUrl: payload.data!.url,
        uploadedFileName: file.name,
      }));
    } catch {
      clearFileInputElement(checklistItemId);
      updateDraft(checklistItemId, (prev) => ({
        ...prev,
        uploading: false,
        uploadError: "Lỗi kết nối khi tải ảnh. Vui lòng thử lại.",
      }));
    }
  }

  function handleClearPhoto(checklistItemId: number) {
    clearFileInputElement(checklistItemId);
    updateDraft(checklistItemId, (prev) => ({
      ...prev,
      photoUrl: "",
      uploadedFileName: null,
      uploadError: null,
    }));
    clearEntryValidationField(checklistItemId, "photoUrl");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const isoTimestamp = toIsoTimestamp(capturedAt);
    const payloadEntries = checklistTemplate.map((item) => {
      const draft = drafts[item.id];
      return {
        checklistItemId: item.id,
        state: draft?.state || undefined,
        note: draft?.note.trim() || undefined,
        photoUrl: draft?.photoUrl.trim() || undefined,
      };
    });

    const draftResult = validateConditionReportDraft(
      {
        otcCode,
        capturedAt: isoTimestamp,
        note: overallNote.trim() || undefined,
        entries: payloadEntries,
      },
      checklistTemplate,
    );

    if (!draftResult.valid) {
      setValidation(draftResult);
      setErrorMessage(catalogErrorMessage("ERR-USR-013"));
      return;
    }

    setValidation(null);
    setSubmitting(true);

    try {
      const endpoint = isPickup
        ? `/api/bookings/${bookingId}/pickup`
        : `/api/bookings/${bookingId}/return`;
      const idempotencyKey = getOrCreateIdempotencyKey();

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          otcCode: otcCode.trim(),
          idempotencyKey,
          capturedAt: isoTimestamp,
          note: overallNote.trim() || undefined,
          entries: payloadEntries,
        }),
      });

      const payload = (await response.json()) as {
        data?: BookingHandoverDetailView;
        error?: string;
      };

      if (!response.ok || !payload.data) {
        setErrorMessage(
          payload.error ??
            "Không thể xác nhận biên bản tình trạng thiết bị. Vui lòng kiểm tra lại.",
        );
        return;
      }

      const okText = isPickup
        ? `Đã hoàn thành biên bản nhận đồ cho "${itemTitle}" và gửi thông báo NTF-007 cho chủ thiết bị.`
        : `Đã hoàn thành biên bản trả đồ cho "${itemTitle}" và gửi thông báo NTF-008 cho người thuê.`;

      setSuccessMessage(okText);
      success(okText);
      router.refresh();
    } catch {
      setErrorMessage("Không thể kết nối máy chủ. Vui lòng thử lại sau.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>
              {isPickup
                ? "Lập biên bản nhận đồ (PICKUP)"
                : "Lập biên bản trả đồ (RETURN)"}
            </CardTitle>
            <p className="mt-1 text-xs leading-5 text-[var(--color-text-muted)]">
              {isPickup
                ? "Đánh giá đầy đủ từng mục trước khi bấm xác nhận nhận đồ. Mục có vấn đề bắt buộc nhập ghi chú và đính kèm tối thiểu 1 ảnh thực tế."
                : "Kiểm tra lại tình trạng thiết bị khi nhận lại từ người thuê. Biên bản trả đồ là căn cứ đối chiếu cọc 48 giờ và khiếu nại (nếu có)."}
            </p>
          </div>
          <Badge
            variant={validation?.photosError ? "danger" : "info"}
            className="w-fit shrink-0"
          >
            Ảnh: {attachedPhotoCount}/10 (tối thiểu 1)
          </Badge>
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[var(--color-navy)]">
                Mã bạn cần nhập (OTC · 6 ký tự)
              </p>
              <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
                {otcCode.length}/6 ký tự
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-[var(--color-text-muted)]">
              {isPickup
                ? "Chủ thiết bị cung cấp mã 6 ký tự tại điểm hẹn; bạn nhập mã này để xác nhận nhận đồ. Mã chỉ dùng một lần."
                : "Người thuê cung cấp mã 6 ký tự tại điểm hẹn; bạn nhập mã này để xác nhận đã nhận lại thiết bị. Mã chỉ dùng một lần."}
            </p>
            <div className="mt-3 max-w-xs">
              <Input
                label={
                  isPickup
                    ? "Mã xác thực nhận đồ (OTC)"
                    : "Mã xác thực trả đồ (OTC)"
                }
                placeholder="VD: AB2K9M"
                value={otcCode}
                error={validation?.otcCodeError}
                maxLength={6}
                minLength={6}
                autoComplete="one-time-code"
                className="font-mono uppercase tracking-[0.2em]"
                onChange={(event) => {
                  resetIdempotencyKey();
                  const cleaned = event.target.value
                    .replace(/[^a-zA-Z0-9]/g, "")
                    .toUpperCase()
                    .slice(0, 6);
                  setOtcCode(cleaned);
                  setValidation((prev) =>
                    prev ? { ...prev, otcCodeError: undefined } : prev,
                  );
                }}
                helperText="Nhập đúng 6 ký tự chữ và số từ màn hình đối tác."
                required
                fullWidth
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Thời điểm chụp ảnh thực tế"
              type="datetime-local"
              value={capturedAt}
              error={validation?.capturedAtError}
              onChange={(event) => {
                resetIdempotencyKey();
                setCapturedAt(event.target.value);
                setValidation((prev) =>
                  prev ? { ...prev, capturedAtError: undefined } : prev,
                );
              }}
              helperText="Bắt buộc có dấu thời gian thực tế theo E-R6 (không thu thập GPS)."
              required
              fullWidth
            />
            <Input
              label="Ghi chú chung của biên bản (tùy chọn)"
              placeholder="Ví dụ: Giao tại điểm hẹn đúng giờ, đủ phụ kiện..."
              value={overallNote}
              error={validation?.overallNoteError}
              onChange={(event) => {
                resetIdempotencyKey();
                setOverallNote(event.target.value);
                setValidation((prev) =>
                  prev ? { ...prev, overallNoteError: undefined } : prev,
                );
              }}
              fullWidth
            />
          </div>

          {validation?.photosError && (
            <div className="rounded-lg border border-[var(--color-status-error)] bg-red-50 px-4 py-3 text-xs font-medium text-[var(--color-status-error)]">
              {validation.photosError}
            </div>
          )}

          <div className="space-y-4">
            {checklistTemplate.map((item, index) => {
              const draft = drafts[item.id] ?? createEmptyEntryDraft();
              const entryError = validation?.entryErrors[item.id];
              const hasEntryError = Boolean(
                entryError?.state ||
                  entryError?.note ||
                  entryError?.photoUrl ||
                  draft.uploadError,
              );
              const previewUrl = safePreviewUrl(draft.photoUrl);
              const groupName = `checklist-${phase}-${item.id}`;

              return (
                <fieldset
                  key={item.id}
                  className={`space-y-4 rounded-xl border p-4 transition-colors ${
                    hasEntryError
                      ? "border-[var(--color-status-error)] bg-red-50/40"
                      : "border-[var(--color-border-subtle)] bg-[var(--color-bg-base)]"
                  }`}
                >
                  <legend className="px-1 text-sm font-semibold text-[var(--color-navy)]">
                    {index + 1}. {item.label}
                    {item.required ? " *" : ""}
                  </legend>

                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-3">
                      <label
                        className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                          draft.state === "OK"
                            ? "border-[var(--color-green)] bg-[var(--color-status-success-surface)] text-[var(--color-green)]"
                            : entryError?.state
                              ? "border-[var(--color-status-error)] bg-white text-[var(--color-text-main)]"
                              : "border-[var(--color-border-control)] bg-white text-[var(--color-text-main)]"
                        }`}
                      >
                        <input
                          type="radio"
                          name={groupName}
                          value="OK"
                          checked={draft.state === "OK"}
                          onChange={() => {
                            updateDraft(item.id, (prev) => ({
                              ...prev,
                              state: "OK",
                            }));
                            clearEntryValidationField(item.id, "state");
                            clearEntryValidationField(item.id, "note");
                          }}
                          className="h-4 w-4 accent-[var(--color-green)]"
                        />
                        <span>Đạt (OK)</span>
                      </label>

                      <label
                        className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                          draft.state === "NOT_OK"
                            ? "border-amber-500 bg-amber-50 text-amber-900"
                            : entryError?.state
                              ? "border-[var(--color-status-error)] bg-white text-[var(--color-text-main)]"
                              : "border-[var(--color-border-control)] bg-white text-[var(--color-text-main)]"
                        }`}
                      >
                        <input
                          type="radio"
                          name={groupName}
                          value="NOT_OK"
                          checked={draft.state === "NOT_OK"}
                          onChange={() => {
                            updateDraft(item.id, (prev) => ({
                              ...prev,
                              state: "NOT_OK",
                            }));
                            clearEntryValidationField(item.id, "state");
                          }}
                          className="h-4 w-4 accent-amber-600"
                        />
                        <span>Có vấn đề (NOT_OK)</span>
                      </label>
                    </div>

                    {entryError?.state && (
                      <p className="text-xs font-medium text-[var(--color-status-error)]">
                        {entryError.state}
                      </p>
                    )}
                  </div>

                  <Input
                    label={
                      draft.state === "NOT_OK"
                        ? "Mô tả chi tiết khuyết tật (bắt buộc)"
                        : "Ghi chú hạng mục (tùy chọn)"
                    }
                    placeholder={
                      draft.state === "NOT_OK"
                        ? "Mô tả rõ vị trí trầy xước, nứt vỡ hoặc phụ kiện thiếu..."
                        : "Ghi chú thêm nếu cần..."
                    }
                    value={draft.note}
                    error={entryError?.note}
                    onChange={(event) => {
                      updateDraft(item.id, (prev) => ({
                        ...prev,
                        note: event.target.value,
                      }));
                      clearEntryValidationField(item.id, "note");
                    }}
                    required={draft.state === "NOT_OK"}
                    fullWidth
                  />

                  <div className="grid gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor={`upload-${phase}-${item.id}`}
                        className="text-xs font-semibold text-[var(--color-text-main)]"
                      >
                        Tải ảnh thực tế (JPG/PNG ≤ 5MB)
                      </label>
                      <input
                        ref={(el) => {
                          fileInputRefs.current[item.id] = el;
                        }}
                        id={`upload-${phase}-${item.id}`}
                        type="file"
                        accept="image/jpeg,image/png"
                        disabled={draft.uploading || submitting}
                        aria-invalid={Boolean(draft.uploadError)}
                        onChange={(event) => {
                          const file = event.target.files?.[0] ?? null;
                          void handleFileUpload(item.id, file);
                        }}
                        className={`block w-full rounded-lg border bg-white px-3 py-2 text-xs text-[var(--color-text-main)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--color-bg-muted)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--color-navy)] ${
                          draft.uploadError || validation?.photosError
                            ? "border-[var(--color-status-error)]"
                            : "border-[var(--color-border-control)]"
                        }`}
                      />
                      {draft.uploading && (
                        <p className="text-xs text-[var(--color-text-muted)]">
                          Đang kiểm tra định dạng và tải ảnh...
                        </p>
                      )}
                      {(draft.uploadError ||
                        entryError?.photoUrl ||
                        (validation?.photosError && !draft.photoUrl.trim())) && (
                        <p className="text-xs font-medium text-[var(--color-status-error)]">
                          {draft.uploadError ??
                            entryError?.photoUrl ??
                            "Cần tối thiểu 1 ảnh cho biên bản."}
                        </p>
                      )}
                    </div>

                  </div>

                  {draft.photoUrl.trim() && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-muted)]">
                        <span>
                          Ảnh đang dùng:{" "}
                          <strong className="text-[var(--color-navy)]">
                            {draft.uploadedFileName
                              ? `Tệp đã tải lên (${draft.uploadedFileName})`
                              : "Tệp đã tải lên"}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleClearPhoto(item.id)}
                          className="font-semibold text-[var(--color-status-error)] underline underline-offset-4 hover:opacity-80"
                        >
                          Xóa ảnh
                        </button>
                      </div>

                      {previewUrl && (
                        <div className="overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-white">
                          <Image
                            src={previewUrl}
                            alt={`Xem trước ảnh ${item.label}`}
                            width={480}
                            height={300}
                            className="h-auto max-h-56 w-full object-contain"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </fieldset>
              );
            })}
          </div>

          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-4 py-3 text-xs leading-5 text-[var(--color-text-muted)]">
            Biên bản sau khi xác nhận sẽ bị <strong>khóa ở chế độ chỉ đọc</strong> và không thể chỉnh sửa hoặc xóa (E-R6 / E-R7). Hệ thống không thu thập tọa độ GPS.
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-[var(--color-status-error)] bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <p className="font-semibold">{errorMessage}</p>
              {validation && validation.summaryMessages.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-xs font-medium">
                  {validation.summaryMessages.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="rounded-lg border border-[var(--color-status-success-border)] bg-[var(--color-status-success-surface)] px-4 py-3 text-sm font-medium text-[var(--color-green)]"
            >
              {successMessage}
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={submitting}
              disabled={submitting}
              className="w-full sm:w-auto"
            >
              {isPickup ? "Xác nhận nhận đồ" : "Xác nhận đã nhận lại đồ"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
