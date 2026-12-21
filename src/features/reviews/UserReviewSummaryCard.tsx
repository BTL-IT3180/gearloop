import {
  Card,
  ButtonLink,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import type { UserReviewSummaryView } from "@/server/services/review.service";

export function formatAverageRating(averageRating: number): string {
  return averageRating.toFixed(1);
}

export function UserReviewSummaryCard({
  summary,
}: {
  summary: UserReviewSummaryView;
}) {
  const averageRating = summary.averageRating;
  const hasReviews = summary.reviewCount > 0 && averageRating !== null;

  return (
    <Card aria-labelledby="review-summary-heading">
      <CardHeader>
        <CardTitle as="h2" id="review-summary-heading">
          Uy tín đánh giá tổng hợp
        </CardTitle>
        <CardDescription>
          Tổng hợp từ các đơn thuê đã kết thúc.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          data-testid="review-summary-box"
          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-4 py-4"
        >
          {hasReviews ? (
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-base text-[var(--color-navy)]">
              <strong
                data-testid="review-summary-average"
                className="text-xl font-bold tabular-nums"
              >
                ★ {formatAverageRating(averageRating)} / 5
              </strong>
              <span aria-hidden="true" className="text-[var(--color-text-muted)]">
                ·
              </span>
              <span
                data-testid="review-summary-count"
                className="text-sm font-medium text-[var(--color-text-main)]"
              >
                Dựa trên {summary.reviewCount} lượt đánh giá
              </span>
            </p>
          ) : (
            <EmptyState
              data-testid="review-summary-empty"
              title="Chưa có đánh giá nào"
              description="Điểm tổng hợp sẽ hiện sau khi có đánh giá đầu tiên."
              action={<ButtonLink href="/items" variant="outline">Xem tin cho thuê</ButtonLink>}
            />
          )}
          <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
            Chỉ hiển thị điểm tổng hợp; ẩn danh tính người chấm và chi tiết từng
            đơn thuê để bảo vệ quyền riêng tư.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
