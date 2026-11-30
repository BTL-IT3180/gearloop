"use client";

import { useState } from "react";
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
import type { ApiResponse } from "@/lib/api-response";

export interface CategoryOption {
  readonly id: number;
  readonly name: string;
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
}: {
  readonly categories: readonly CategoryOption[];
}) {
  const router = useRouter();
  const { success } = useToast();

  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState(
    categories[0] ? String(categories[0].id) : "",
  );
  const [description, setDescription] = useState("");
  const [pricePerDayVnd, setPricePerDayVnd] = useState("");
  const [replacementValueVnd, setReplacementValueVnd] = useState("");
  const [depositPercent, setDepositPercent] = useState("30");
  const [photoUrls, setPhotoUrls] = useState<string[]>([""]);
  const [availabilityRanges, setAvailabilityRanges] = useState<
    AvailabilityRangeField[]
  >([{ startDate: formatUtcOffsetDate(0), endDate: formatUtcOffsetDate(6) }]);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handlePhotoChange = (index: number, value: string) => {
    setPhotoUrls((prev) => prev.map((item, i) => (i === index ? value : item)));
  };

  const handleAddPhoto = () => {
    if (photoUrls.length >= 10) return;
    setPhotoUrls((prev) => [...prev, ""]);
  };

  const handleRemovePhoto = (index: number) => {
    if (photoUrls.length <= 1) return;
    setPhotoUrls((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRangeChange = (
    index: number,
    field: keyof AvailabilityRangeField,
    value: string,
  ) => {
    setAvailabilityRanges((prev) =>
      prev.map((range, i) =>
        i === index ? { ...range, [field]: value } : range,
      ),
    );
  };

  const handleAddRange = () => {
    setAvailabilityRanges((prev) => [...prev, { startDate: "", endDate: "" }]);
  };

  const handleRemoveRange = (index: number) => {
    if (availabilityRanges.length <= 1) return;
    setAvailabilityRanges((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const cleanedPhotos = photoUrls
        .map((url) => url.trim())
        .filter((url) => url.length > 0);

      const response = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          categoryId: Number(categoryId),
          description,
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
        }),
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

      success(
        "Thiết bị của bạn đã được công khai trên GearLoop.",
        "Đăng tin thành công",
      );
      router.push("/my-items");
      router.refresh();
    } catch {
      setErrorMessage("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="mx-auto max-w-3xl">
      <CardHeader>
        <CardTitle>Đăng tin cho thuê thiết bị</CardTitle>
        <p className="text-sm text-slate-600">
          Điền đầy đủ thông tin thiết bị, mức giá, tỷ lệ cọc (20%–50%) và các
          khung ngày rảnh để người thuê đặt lịch.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="title"
              name="title"
              label="Tiêu đề thiết bị"
              placeholder="Ví dụ: Sony A7 III + Lens 24-70mm"
              required
              fullWidth
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Select
              id="categoryId"
              name="categoryId"
              label="Danh mục"
              required
              fullWidth
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              options={categories.map((c) => ({ label: c.name, value: c.id }))}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="description"
              className="text-sm font-medium text-slate-800"
            >
              Mô tả &amp; tình trạng thiết bị{" "}
              <span className="text-red-600">*</span>
            </label>
            <textarea
              id="description"
              name="description"
              rows={4}
              required
              placeholder="Mô tả chi tiết thiết bị, phụ kiện đi kèm và tình trạng hiện tại..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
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
              value={pricePerDayVnd}
              onChange={(e) => setPricePerDayVnd(e.target.value)}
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
              value={replacementValueVnd}
              onChange={(e) => setReplacementValueVnd(e.target.value)}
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
              value={depositPercent}
              onChange={(e) => setDepositPercent(e.target.value)}
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-800">
                Ảnh thực tế (URL, tối thiểu 1 ảnh){" "}
                <span className="text-red-600">*</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddPhoto}
                disabled={photoUrls.length >= 10}
              >
                + Thêm URL ảnh
              </Button>
            </div>
            <div className="space-y-2">
              {photoUrls.map((url, index) => (
                <div key={index} className="flex gap-2">
                  <Input
                    aria-label={`URL ảnh ${index + 1}`}
                    placeholder="https://... hoặc /images/camera.jpg"
                    fullWidth
                    value={url}
                    onChange={(e) => handlePhotoChange(index, e.target.value)}
                  />
                  {photoUrls.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemovePhoto(index)}
                    >
                      Xóa
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-800">
                Khung ngày rảnh <span className="text-red-600">*</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddRange}
              >
                + Thêm khung ngày
              </Button>
            </div>
            <div className="space-y-2">
              {availabilityRanges.map((range, index) => (
                <div
                  key={index}
                  className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <Input
                    type="date"
                    label={`Từ ngày (khung ${index + 1})`}
                    fullWidth
                    value={range.startDate}
                    onChange={(e) =>
                      handleRangeChange(index, "startDate", e.target.value)
                    }
                  />
                  <Input
                    type="date"
                    label={`Đến ngày (khung ${index + 1})`}
                    fullWidth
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
                      onClick={() => handleRemoveRange(index)}
                    >
                      Xóa
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {errorMessage}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push("/my-items")}
            >
              Hủy
            </Button>
            <Button type="submit" isLoading={submitting}>
              {submitting ? "Đang đăng tin..." : "Xuất bản tin"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
