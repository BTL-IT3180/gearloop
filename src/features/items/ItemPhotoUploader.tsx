"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import type { ApiResponse } from "@/lib/api-response";
import { MAX_CONDITION_PHOTO_BYTES } from "@/lib/validation/condition-report";
import { MAX_ITEM_PHOTOS, MIN_ITEM_PHOTOS } from "@/lib/validation/item";

const ACCEPTED_MIME_TYPES = new Set(["image/jpeg", "image/png"]);

export function ItemPhotoUploader({
  id,
  photos,
  onChange,
  error,
  disabled = false,
  compact = false,
}: {
  readonly id: string;
  readonly photos: readonly string[];
  readonly onChange: (nextPhotos: string[]) => void;
  readonly error?: string;
  readonly disabled?: boolean;
  readonly compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const displayError = uploadError ?? error;
  const remainingSlots = MAX_ITEM_PHOTOS - photos.length;

  async function handleFileSelect(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    if (inputRef.current) {
      inputRef.current.value = "";
    }

    setUploadError(null);

    if (files.length > remainingSlots) {
      setUploadError(
        remainingSlots <= 0
          ? `Tin đăng chỉ được tối đa ${MAX_ITEM_PHOTOS} ảnh.`
          : `Chỉ có thể thêm tối đa ${remainingSlots} ảnh nữa (tổng ${MAX_ITEM_PHOTOS} ảnh).`,
      );
      return;
    }

    setUploading(true);
    const accumulated = [...photos];
    let firstError: string | null = null;

    try {
      for (const file of files) {
        if (!ACCEPTED_MIME_TYPES.has(file.type)) {
          firstError ??= "Chỉ hỗ trợ ảnh định dạng JPG hoặc PNG.";
          continue;
        }
        if (file.size <= 0) {
          firstError ??= "Tệp ảnh rỗng hoặc không đọc được.";
          continue;
        }
        if (file.size > MAX_CONDITION_PHOTO_BYTES) {
          firstError ??= "Mỗi ảnh phải có dung lượng tối đa 5MB.";
          continue;
        }

        const formData = new FormData();
        formData.append("file", file);

        const response = await fetch("/api/item-photos", {
          method: "POST",
          body: formData,
        });
        const payload = (await response.json()) as ApiResponse<{ url: string }>;
        if (!response.ok || "error" in payload) {
          firstError ??=
            "error" in payload
              ? payload.error
              : "Không thể tải ảnh lên. Vui lòng thử lại.";
          continue;
        }

        accumulated.push(payload.data.url);
        onChange([...accumulated]);
      }

      if (firstError) {
        setUploadError(firstError);
      }
    } catch {
      setUploadError("Không thể kết nối máy chủ khi tải ảnh lên.");
    } finally {
      setUploading(false);
    }
  }

  function handleRemovePhoto(index: number) {
    setUploadError(null);
    onChange(photos.filter((_, i) => i !== index));
  }

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      className={compact ? "space-y-2.5" : "space-y-3 border-t border-[var(--color-border-subtle)] pt-6"}
    >
      <div className="space-y-1">
        <label
          id={`${id}-label`}
          htmlFor={id}
          className={
            compact
              ? "block text-xs font-semibold text-[var(--color-text-main)]"
              : "block text-sm font-semibold text-[var(--color-text-main)]"
          }
        >
          Ảnh thiết bị (từ {MIN_ITEM_PHOTOS} đến {MAX_ITEM_PHOTOS} ảnh){" "}
          <span aria-hidden="true" className="text-[var(--color-status-error)]">
            *
          </span>
        </label>
        <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
          Tải lên ảnh thật của thiết bị (JPG hoặc PNG, tối đa 5MB mỗi ảnh).
        </p>
      </div>

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png"
        multiple
        disabled={uploading || disabled || remainingSlots <= 0}
        aria-label="Tải ảnh thiết bị (JPG/PNG ≤ 5MB)"
        aria-invalid={Boolean(displayError)}
        aria-describedby={displayError ? `${id}-error` : undefined}
        onChange={(event) => {
          void handleFileSelect(event.target.files);
        }}
        className={`block w-full rounded-lg border bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-text-main)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--color-bg-base)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--color-text-main)] disabled:cursor-not-allowed disabled:opacity-60 ${
          displayError
            ? "border-[var(--color-status-error)]"
            : "border-[var(--color-border-control)]"
        }`}
      />

      {uploading && (
        <p role="status" className="text-xs text-[var(--color-text-muted)]">
          Đang tải ảnh lên...
        </p>
      )}

      {displayError && (
        <p
          id={`${id}-error`}
          className="text-xs font-medium text-[var(--color-status-error)]"
        >
          {displayError}
        </p>
      )}

      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((url, index) => (
            <div
              key={`${url}-${index}`}
              className="overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={index === 0 ? "Ảnh chính của thiết bị" : `Ảnh thiết bị ${index + 1}`}
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="text-xs font-medium text-[var(--color-text-muted)]">
                  {index === 0 ? "Ảnh chính" : `Ảnh ${index + 1}`}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled || uploading}
                  aria-label={`Xóa ảnh ${index + 1}`}
                  className="h-auto px-2 py-1 text-xs text-[var(--color-status-error)]"
                  onClick={() => handleRemovePhoto(index)}
                >
                  Xóa
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
