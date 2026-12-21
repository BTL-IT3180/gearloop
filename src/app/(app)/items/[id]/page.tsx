import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Badge,
  ButtonLink,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import {
  BookingRequestForm,
  type BookingViewerState,
} from "@/features/bookings/BookingRequestForm";
import { formatDayRange, formatPercent, formatVnd } from "@/features/items/format";
import { formatAverageRating } from "@/features/reviews/UserReviewSummaryCard";
import { getCurrentUser } from "@/lib/auth";
import { AppError } from "@/server/errors";
import {
  getPublicItemDetail,
  type PublicItemDetail,
} from "@/server/services/public-item-service";
import {
  getItemOwnerReviewSummary,
  type UserReviewSummaryView,
} from "@/server/services/review.service";

// Tin công khai thay đổi liên tục (ẩn/khoá chủ, booking chiếm lịch) nên luôn dựng trang theo yêu cầu.
export const dynamic = "force-dynamic";

// Điểm nhận đồ công khai (E-R8 / #289): chỉ hiển thị các PickupPoint ACTIVE gắn với tin.

function PhotoGallery({ photos, title }: { photos: PublicItemDetail["photos"]; title: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Ảnh thực tế</CardTitle>
        <CardDescription>Hình ảnh chủ thiết bị đăng kèm theo tin.</CardDescription>
      </CardHeader>
      <CardContent>
        {photos.length === 0 ? (
          <EmptyState
            title="Chưa có ảnh thực tế"
            description="Xem phần mô tả để biết thêm thông tin về thiết bị."
            icon={<Icon name="camera" size={24} />}
            action={<ButtonLink href="#mo-ta-thiet-bi" variant="outline">Xem mô tả thiết bị</ButtonLink>}
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((photo, index) => (
              <li
                key={photo.id}
                className={`aspect-[4/3] overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] ${
                  index === 0 ? "col-span-2 sm:row-span-2" : ""
                }`}
              >
                <Image
                  src={photo.url}
                  alt={`Ảnh thực tế thứ ${index + 1} của ${title}`}
                  width={800}
                  height={600}
                  sizes={index === 0 ? "(max-width: 640px) 100vw, 640px" : "(max-width: 640px) 50vw, 320px"}
                  className="h-full w-full object-cover"
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function PriceCard({
  rateTiers,
  dailyPriceVnd,
}: {
  rateTiers: PublicItemDetail["rateTiers"];
  dailyPriceVnd: number | null;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Bảng bậc giá thuê</CardTitle>
        <CardDescription>
          Giá thuê/ngày thấp nhất:{" "}
          <strong className="font-semibold tabular-nums text-[var(--color-text-main)]">{formatVnd(dailyPriceVnd)}</strong>
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rateTiers.length === 0 ? (
          <EmptyState
            title="Chưa có giá thuê theo bậc ngày"
            description="Các khoản tiền sẽ được thống nhất khi gửi yêu cầu thuê."
            action={<ButtonLink href="/items" variant="outline">Xem tin cho thuê khác</ButtonLink>}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Số ngày thuê</TableHead>
                <TableHead scope="col" className="text-right">
                  Giá thuê/ngày
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rateTiers.map((tier) => {
                // Bậc cuối có maxDays là null thì tính "trở lên".
                const tierLabel =
                  tier.maxDays === null
                    ? `Từ ${tier.minDays} ngày trở lên`
                    : `Từ ${tier.minDays} đến ${tier.maxDays} ngày`;
                return (
                  <TableRow key={tier.id}>
                    <TableCell>{tierLabel}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatVnd(tier.pricePerDayVnd)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function DepositCard({
  deposit,
  replacementValueVnd,
}: {
  deposit: PublicItemDetail["deposit"];
  replacementValueVnd: number;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Tiền cọc</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2.5 text-sm">
        {deposit === null ? (
          <EmptyState
            title="Chưa niêm yết tỷ lệ cọc"
            description="Chủ thiết bị chưa công bố tỷ lệ cọc cho tin này."
            action={<ButtonLink href="/items" variant="outline">Xem tin cho thuê khác</ButtonLink>}
          />
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--color-text-muted)]">Tỷ lệ cọc</span>
              <span className="font-semibold tabular-nums text-[var(--color-text-main)]">{formatPercent(deposit.percent)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--color-text-muted)]">Số tiền cọc</span>
              <span className="font-semibold tabular-nums text-[var(--color-text-main)]">{formatVnd(deposit.amountVnd)}</span>
            </div>
          </>
        )}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-3">
          <span className="text-[var(--color-text-muted)]">Giá trị thay thế</span>
          <span className="text-right font-medium tabular-nums text-[var(--color-text-main)]">{formatVnd(replacementValueVnd)}</span>
        </div>
      </CardContent>
    </Card>
  );
}

function AvailabilityCard({
  availabilityWindows,
}: {
  availabilityWindows: PublicItemDetail["availabilityWindows"];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Khung ngày còn trống</CardTitle>
        <CardDescription>Các khoảng ngày còn trống lịch, chưa có người đặt.</CardDescription>
      </CardHeader>
      <CardContent>
        {availabilityWindows.length === 0 ? (
          <EmptyState
            title="Hiện chưa có khung ngày nào còn trống"
            description="Hãy thử chọn khoảng ngày khác, hoặc quay lại danh sách tin để xem thiết bị khác."
            action={
              <ButtonLink href="/items" variant="outline">Về danh sách tin cho thuê</ButtonLink>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {availabilityWindows.map((slot) => (
              <li
                key={`${slot.from}-${slot.to}`}
                className="flex items-center gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 py-2.5"
              >
                <Icon name="calendar" size={16} className="shrink-0 text-[var(--color-text-muted)]" />
                <span className="font-medium text-[var(--color-text-main)]">
                  {formatDayRange(slot.from, slot.to)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function OwnerCard({
  owner,
  reviewSummary,
}: {
  owner: PublicItemDetail["owner"];
  reviewSummary: UserReviewSummaryView | null;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Chủ thiết bị</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="flex items-center gap-2 text-sm font-medium text-[var(--color-text-main)]">
          <Icon name="user" size={18} className="text-[var(--color-text-muted)]" />
          {reviewSummary ? (
            <Link
              href={`/users/${reviewSummary.targetUserId}`}
              className="underline decoration-[var(--color-border-subtle)] underline-offset-4 hover:text-[var(--color-green)]"
            >
              {owner.fullName}
            </Link>
          ) : (
            owner.fullName
          )}
        </p>
        {reviewSummary && (
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 py-2.5 text-xs text-[var(--color-text-main)]">
            {reviewSummary.reviewCount > 0 &&
            reviewSummary.averageRating !== null ? (
              <p className="font-semibold text-[var(--color-navy)] tabular-nums">
                ★ {formatAverageRating(reviewSummary.averageRating)} / 5 ·{" "}
                {reviewSummary.reviewCount} lượt đánh giá
              </p>
            ) : (
              <EmptyState
                title="Chưa có đánh giá nào"
                description="Điểm tổng hợp sẽ hiện khi chủ thiết bị nhận được đánh giá."
                action={<ButtonLink href={`/users/${reviewSummary.targetUserId}`} variant="outline">Xem hồ sơ uy tín</ButtonLink>}
              />
            )}
            {reviewSummary.reviewCount > 0 && reviewSummary.averageRating !== null && (
              <Link
                href={`/users/${reviewSummary.targetUserId}`}
                className="mt-1 inline-block font-semibold text-[var(--color-green)] underline-offset-4 hover:underline"
              >
                Xem hồ sơ uy tín <Icon name="arrow" size={14} className="inline-block" />
              </Link>
            )}
          </div>
        )}
        <p className="border-t border-[var(--color-border-subtle)] pt-3 text-xs leading-relaxed text-[var(--color-text-muted)]">
          GearLoop chỉ hiển thị tên chủ thiết bị; không công khai email, số điện thoại và mọi
          thông tin liên hệ khác.
        </p>
      </CardContent>
    </Card>
  );
}

export default async function ItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: rawId } = await params;
  const itemId = Number(rawId);
  // Id sai định dạng cũng rơi vào luồng 404 như tin không tồn tại để không tiết lộ tin có thật.
  if (!Number.isInteger(itemId) || itemId <= 0) {
    notFound();
  }

  let detail: PublicItemDetail;
  try {
    detail = await getPublicItemDetail(itemId);
  } catch (error) {
    // Tin không tồn tại, đã ARCHIVED/SUSPENDED hoặc chủ bị khóa → 404; lỗi hệ thống vẫn được ném ra.
    if (error instanceof AppError && error.code === "ERR-USR-004") notFound();
    throw error;
  }

  const user = await getCurrentUser();
  let ownerReviewSummary: UserReviewSummaryView | null = null;
  if (user) {
    try {
      ownerReviewSummary = await getItemOwnerReviewSummary(user, detail.id);
    } catch (error) {
      if (!(error instanceof AppError)) {
        throw error;
      }
    }
  }
  const viewerState: BookingViewerState = !user
    ? "guest"
    : user.role === "RENTER"
      ? "renter"
      : "non_renter";

  const description =
    detail.description ?? "Chưa có mô tả chi tiết cho thiết bị này.";
  const condition =
    detail.condition ?? "Chưa có thông tin tình trạng cho thiết bị này.";

  return (
    <div className="page-width py-6 md:py-10">
      <nav aria-label="Điều hướng" className="mb-5 text-sm">
        <Link href="/items" className="inline-flex min-h-8 items-center gap-1.5 font-semibold text-[var(--color-text-main)] hover:text-[var(--color-brand-hover)]">
          <Icon name="arrow" size={16} className="rotate-180" />
          Danh sách tin cho thuê
        </Link>
      </nav>

      <header className="mb-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">{detail.category.name}</Badge>
        </div>
        <h1 className="max-w-4xl text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-main)] md:text-3xl">
          {detail.title}
        </h1>
      </header>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
          <PhotoGallery photos={detail.photos} title={detail.title} />
          <Card className="order-2 lg:order-none">
            <CardHeader>
              <CardTitle as="h2">Tình trạng thiết bị</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--color-text-main)]">
                {condition}
              </p>
            </CardContent>
          </Card>
          <Card id="mo-ta-thiet-bi" className="order-3 lg:order-none">
            <CardHeader>
              <CardTitle as="h2">Mô tả chi tiết</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--color-text-main)]">
                {description}
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
          <div className="order-1 lg:order-none">
            <BookingRequestForm
              itemId={detail.id}
              rateTiers={detail.rateTiers}
              replacementValueVnd={detail.replacementValueVnd}
              depositPercent={detail.deposit?.percent ?? null}
              availabilityWindows={detail.availabilityWindows}
              pickupPoints={detail.pickupPoints}
              viewerState={viewerState}
            />
          </div>
          <aside className="order-3 flex min-w-0 flex-col gap-4 md:gap-6 lg:order-none">
            <Card>
              <CardHeader>
                <CardTitle as="h2">Điểm nhận đồ công khai</CardTitle>
                <CardDescription>
                  Các điểm bàn giao đã kiểm duyệt thuộc tin đăng này (không hiển thị địa chỉ riêng tư).
                </CardDescription>
              </CardHeader>
              <CardContent>
                {detail.pickupPoints.length === 0 ? (
                  <EmptyState
                    title="Chưa có điểm nhận đồ công khai"
                    description="Chủ thiết bị chưa chọn điểm bàn giao cho tin này."
                    action={<ButtonLink href="/items" variant="outline">Xem tin cho thuê khác</ButtonLink>}
                  />
                ) : (
                  <ul className="space-y-3 text-sm">
                    {detail.pickupPoints.map((point) => (
                      <li
                        key={point.id}
                        className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-3"
                      >
                        <p className="font-semibold text-[var(--color-text-main)]">{point.name}</p>
                        <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                          {point.publicAddress} · {point.area}
                        </p>
                        {point.note && (
                          <p className="mt-1 text-xs text-[var(--color-text-muted)]">{point.note}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            <PriceCard rateTiers={detail.rateTiers} dailyPriceVnd={detail.dailyPriceVnd} />
            <DepositCard
              deposit={detail.deposit}
              replacementValueVnd={detail.replacementValueVnd}
            />
            <AvailabilityCard availabilityWindows={detail.availabilityWindows} />
            <OwnerCard owner={detail.owner} reviewSummary={ownerReviewSummary} />
          </aside>
        </div>
      </div>
    </div>
  );
}