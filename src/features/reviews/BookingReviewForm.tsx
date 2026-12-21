"use client";

import type { BookingStatus } from "@prisma/client";
import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { type FormEvent, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { errorMessage } from "@/lib/error-catalog";
import { BOOKING_STATUS_LABELS } from "@/lib/notifications";
import {
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_MAX_RATING,
  REVIEW_MIN_RATING,
} from "@/lib/validation/review";
import type {
  BookingReviewStatusView,
  CreatedReviewView,
} from "@/server/services/review.service";

const RATING_CHOICES = [1, 2, 3, 4, 5] as const;

type BookingReviewFormProps = {
  bookingId: number;
  itemTitle: string;
  bookingStatus: BookingStatus;
  counterpartyId: number;
  counterpartyRoleLabel: "Chủ thiết bị" | "Người thuê";
  counterpartyName: string;
  initialStatus: BookingReviewStatusView;
};

export function BookingReviewForm({
  bookingId,
  itemTitle,
  bookingStatus,
  counterpartyId,
  counterpartyRoleLabel,
  counterpartyName,
  initialStatus,
}: BookingReviewFormProps) {
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasReviewed, setHasReviewed] = useState(initialStatus.hasReviewed);
  const [submittedReview, setSubmittedReview] =
    useState<CreatedReviewView | null>(null);

  const canReview = initialStatus.canReview && !hasReviewed;
  const trimmedComment = comment.trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || hasReviewed || !canReview) {
      return;
    }

    setError(null);

    if (
      rating === null ||
      !Number.isInteger(rating) ||
      rating < REVIEW_MIN_RATING ||
      rating > REVIEW_MAX_RATING
    ) {
      setError(
        `Vui lòng chọn số sao đánh giá là số nguyên từ ${REVIEW_MIN_RATING} đến ${REVIEW_MAX_RATING}.`,
      );
      return;
    }

    if (trimmedComment.length > REVIEW_COMMENT_MAX_LENGTH) {
      setError(
        `Nhận xét không được vượt quá ${REVIEW_COMMENT_MAX_LENGTH} ký tự.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/bookings/${bookingId}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          comment: trimmedComment.length > 0 ? trimmedComment : null,
        }),
      });

      const payload = (await response.json()) as {
        data?: CreatedReviewView;
        error?: string;
        code?: string;
      };

      if (!response.ok || !payload.data) {
        if (payload.code === "ERR-USR-027") {
          setHasReviewed(true);
        }
        setError(payload.error ?? "Không thể gửi đánh giá. Vui lòng thử lại.");
        return;
      }

      setSubmittedReview(payload.data);
      setHasReviewed(true);
    } catch {
      setError(errorMessage("ERR-SYS-001"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card id="danh-gia">
      <CardHeader>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>
              Đánh giá đơn thuê #{bookingId} · {itemTitle}
            </CardTitle>
            <CardDescription className="mt-1">
              Trạng thái đơn thuê: {BOOKING_STATUS_LABELS[bookingStatus]}
            </CardDescription>
          </div>
          {hasReviewed && (
            <Badge variant="success" className="w-fit shrink-0">
              Đã gửi đánh giá
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 text-sm text-[var(--color-text-muted)]">
        <p>
          Đối tượng đánh giá:{" "}
          <strong className="font-semibold text-[var(--color-navy)]">
            {counterpartyRoleLabel} —{" "}
            <Link
              href={`/users/${counterpartyId}`}
              className="underline decoration-[var(--color-border-subtle)] underline-offset-4 hover:text-[var(--color-green)]"
            >
              {counterpartyName}
            </Link>
          </strong>{" "}
          (máy chủ tự xác định theo đơn thuê).
        </p>

        {hasReviewed ? (
          <div
            role="status"
            className="space-y-2 rounded-lg border border-[var(--color-status-success-border)] bg-[var(--color-status-success-surface)] px-4 py-3 text-sm text-[var(--color-green)]"
          >
            <p className="font-semibold text-[var(--color-navy)]">
              Bạn đã gửi đánh giá cho đơn thuê này.
            </p>
            {submittedReview && (
              <p>
                Hệ thống đã ghi nhận đánh giá{" "}
                <strong>{submittedReview.rating} / 5 sao</strong>. Đánh giá
                không thể chỉnh sửa hoặc gửi lại.
              </p>
            )}
            <p className="pt-1">
              <Link
                href={`/users/${counterpartyId}`}
                className="font-semibold text-[var(--color-navy)] underline underline-offset-4 hover:text-[var(--color-green)]"
              >
                Xem điểm tổng hợp trên hồ sơ của {counterpartyName} <Icon name="arrow" size={14} className="inline-block" />
              </Link>
            </p>
          </div>
        ) : !canReview ? (
          <p className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-4 py-3 text-xs leading-5 text-[var(--color-text-muted)]">
            Chỉ có thể đánh giá sau khi đơn thuê đã kết thúc và khoản cọc đã được xử lý.
          </p>
        ) : (
          <form
            aria-label={`Biểu mẫu đánh giá đơn thuê #${bookingId}`}
            className="space-y-4"
            onSubmit={handleSubmit}
            noValidate
          >
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-[var(--color-navy)]">
                Số sao đánh giá * (chọn số nguyên từ {REVIEW_MIN_RATING} đến{" "}
                {REVIEW_MAX_RATING})
              </legend>
              <div className="flex flex-wrap gap-2">
                {RATING_CHOICES.map((value) => {
                  const selected = rating === value;
                  return (
                    <label
                      key={value}
                      className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-[var(--color-brand-primary)] focus-within:ring-offset-1 ${
                        selected
                          ? "border-[var(--color-navy)] bg-[var(--color-brand-primary)] text-[var(--color-navy)]"
                          : "border-[var(--color-border-control)] bg-white text-[var(--color-text-main)] hover:bg-[var(--color-bg-base)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="rating"
                        value={value}
                        checked={selected}
                        disabled={submitting}
                        onChange={() => {
                          setRating(value);
                          setError(null);
                        }}
                        className="h-4 w-4 accent-[var(--color-navy)]"
                      />
                      <span>{value} sao ★</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <label
                htmlFor={`review-comment-${bookingId}`}
                className="block text-sm font-medium text-[var(--color-navy)]"
              >
                Nhận xét (tùy chọn, tối đa {REVIEW_COMMENT_MAX_LENGTH} ký tự)
              </label>
              <textarea
                id={`review-comment-${bookingId}`}
                name="comment"
                rows={3}
                maxLength={REVIEW_COMMENT_MAX_LENGTH}
                value={comment}
                disabled={submitting}
                onChange={(event) => {
                  setComment(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="Chia sẻ trải nghiệm giao nhận và tình trạng thiết bị..."
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border-control)] bg-white px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-navy)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]"
              />
              <p className="mt-1 text-right text-xs tabular-nums text-[var(--color-text-muted)]">
                {comment.length} / {REVIEW_COMMENT_MAX_LENGTH}
              </p>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
              >
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" isLoading={submitting} disabled={submitting}>
                Gửi đánh giá
              </Button>
            </div>
          </form>
        )}

        {hasReviewed && error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
          >
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
