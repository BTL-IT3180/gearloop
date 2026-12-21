"use client";

import { useEffect, useState } from "react";
import { Badge, Card, CardContent, CardHeader, CardTitle, type BadgeVariant } from "@/components/ui";
import { formatVnd } from "@/features/items/format";
import type { PickupPointOption } from "@/features/items/CreateItemForm";
import { type EditableOwnerItem, OwnerItemEditPanel } from "@/features/items/OwnerItemEditPanel";
import { OwnerItemVisibilityControls } from "@/features/items/OwnerItemVisibilityControls";

export type OwnerItemStatus = "ACTIVE" | "ARCHIVED" | "SUSPENDED";

export type OwnerItemCardData = EditableOwnerItem & {
  readonly status: OwnerItemStatus;
  readonly categoryName: string;
  readonly basePrice: number;
  readonly calendarSummary: {
    readonly total: number;
    readonly free: number;
    readonly blocked: number;
    readonly booked: number;
  };
};

const statusLabel: Record<
  OwnerItemStatus,
  { readonly label: string; readonly variant: BadgeVariant }
> = {
  ACTIVE: { label: "Đang mở", variant: "success" },
  ARCHIVED: { label: "Đã lưu trữ", variant: "default" },
  SUSPENDED: { label: "Bị tạm khóa", variant: "danger" },
};

export function OwnerItemCard({
  item,
  todayUtc,
  pickupPoints = [],
}: {
  readonly item: OwnerItemCardData;
  readonly todayUtc: string;
  readonly pickupPoints?: readonly PickupPointOption[];
}) {
  const [currentStatus, setCurrentStatus] = useState<OwnerItemStatus>(item.status);

  useEffect(() => {
    setCurrentStatus(item.status);
  }, [item.status]);

  const status = statusLabel[currentStatus];

  return (
    <article className="min-w-0">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <CardTitle className="min-w-0 break-words leading-snug">{item.title}</CardTitle>
            <Badge role="status" variant={status.variant} className="shrink-0">
              {status.label}
            </Badge>
          </div>
          <p className="text-xs text-[var(--color-text-muted)]">{item.categoryName}</p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[var(--color-text-main)]">
          {item.condition && (
            <p className="line-clamp-2 text-xs leading-relaxed text-[var(--color-text-main)]">
              <span className="font-semibold">Tình trạng:</span> {item.condition}
            </p>
          )}
          {item.description && (
            <p className="line-clamp-2 leading-relaxed text-[var(--color-text-muted)]">
              {item.description}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-[var(--color-border-subtle)] pt-4 text-xs">
            <div className="min-w-0">
              <dt className="text-[var(--color-text-muted)]">Giá thuê/ngày</dt>
              <dd className="mt-1 font-semibold tabular-nums text-[var(--color-text-main)]">
                {formatVnd(item.basePrice)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[var(--color-text-muted)]">Mức cọc</dt>
              <dd className="mt-1 font-semibold tabular-nums text-[var(--color-text-main)]">
                {item.depositPercent}%
                <span className="mt-0.5 block font-normal text-[var(--color-text-muted)]">
                  Giá trị thay thế: {formatVnd(item.replacementValueVnd)}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-text-muted)]">Số ảnh</dt>
              <dd className="mt-1 font-semibold tabular-nums text-[var(--color-text-main)]">
                {item.photos.length}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-text-muted)]">Lịch đã tạo</dt>
              <dd className="mt-1 font-semibold tabular-nums text-[var(--color-text-main)]">
                <span>{item.calendarSummary.total} ngày</span>
                <span className="mt-0.5 block font-normal text-[var(--color-text-muted)]">
                  {item.calendarSummary.free} rảnh · {item.calendarSummary.blocked} bảo trì ·{" "}
                  {item.calendarSummary.booked} đã đặt
                </span>
              </dd>
            </div>
          </dl>
          {currentStatus !== "SUSPENDED" && (
            <div className="space-y-3">
              <OwnerItemEditPanel
                todayUtc={todayUtc}
                pickupPoints={pickupPoints}
                item={{
                  id: item.id,
                  title: item.title,
                  description: item.description,
                  condition: item.condition,
                  replacementValueVnd: item.replacementValueVnd,
                  depositPercent: item.depositPercent,
                  photos: item.photos,
                  rateTiers: item.rateTiers,
                  pickupPointIds: item.pickupPointIds,
                }}
              />
              <OwnerItemVisibilityControls
                itemId={item.id}
                status={currentStatus}
                onStatusChange={setCurrentStatus}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </article>
  );
}
