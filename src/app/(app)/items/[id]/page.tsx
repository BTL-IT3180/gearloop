import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Badge,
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
import { getCurrentUser } from "@/lib/auth";
import { AppError } from "@/server/errors";
import {
  getPublicItemDetail,
  type PublicItemDetail,
} from "@/server/services/public-item-service";

// Tin công khai thay đổi liên tục (ẩn/khoá chủ, booking chiếm lịch) nên luôn dựng trang theo yêu cầu.
export const dynamic = "force-dynamic";

// Ghi chú hiện trạng: schema chưa có bảng PickupPoint (E-R8) và chưa có "tình trạng thiết bị do chủ kê khai",
// nên trang chỉ hiển thị đúng những mục schema đang có theo hợp đồng của `getPublicItemDetail`.

function PhotoGallery({ photos, title }: { photos: PublicItemDetail["photos"]; title: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ảnh thực tế</CardTitle>
        <CardDescription>Hình ảnh chủ thiết bị đăng kèm theo tin.</CardDescription>
      </CardHeader>
      <CardContent>
        {photos.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <Icon name="camera" size={28} />
            <p className="text-sm font-medium text-slate-700">Chưa có ảnh thực tế</p>
            <p className="text-xs leading-relaxed text-slate-500">
              Tin đăng này chưa có ảnh thực tế của thiết bị.
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((photo, index) => (
              <li
                key={photo.id}
                className="overflow-hidden rounded-md border border-slate-200 bg-slate-50"
              >
                <Image
                  src={photo.url}
                  alt={`Ảnh thực tế thứ ${index + 1} của ${title}`}
                  width={800}
                  height={600}
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 320px"
                  className="h-auto w-full object-cover"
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
        <CardTitle>Bảng bậc giá thuê</CardTitle>
        <CardDescription>
          Đơn giá thấp nhất:{" "}
          <strong className="font-semibold text-slate-900">{formatVnd(dailyPriceVnd)}</strong>
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rateTiers.length === 0 ? (
          <p className="text-sm leading-relaxed text-slate-600">
            Chủ thiết bị chưa niêm yết giá thuê theo bậc ngày. Các khoản tiền sẽ được thống nhất khi
            gửi yêu cầu thuê.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Số ngày thuê</TableHead>
                <TableHead scope="col" className="text-right">
                  Đơn giá mỗi ngày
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
                    <TableCell className="text-right font-medium">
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
        <CardTitle>Tiền cọc</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2.5 text-sm">
        {deposit === null ? (
          <p className="leading-relaxed text-slate-600">Chưa niêm yết tỷ lệ cọc.</p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Tỷ lệ cọc</span>
              <span className="font-semibold text-slate-900">{formatPercent(deposit.percent)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Số tiền cọc</span>
              <span className="font-semibold text-slate-900">{formatVnd(deposit.amountVnd)}</span>
            </div>
          </>
        )}
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <span className="text-slate-500">Giá trị thay thế</span>
          <span className="font-medium text-slate-700">{formatVnd(replacementValueVnd)}</span>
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
        <CardTitle>Khung ngày còn trống</CardTitle>
        <CardDescription>Các khoảng ngày chưa có booking chiếm lịch.</CardDescription>
      </CardHeader>
      <CardContent>
        {availabilityWindows.length === 0 ? (
          <EmptyState
            title="Hiện chưa có khung ngày nào còn trống"
            description="Hãy thử chọn khoảng ngày khác, hoặc quay lại danh sách tin để xem thiết bị khác."
            action={
              <Link href="/items" className="text-link">
                Về danh sách tin cho thuê
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {availabilityWindows.map((slot) => (
              <li
                key={`${slot.from}-${slot.to}`}
                className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <Icon name="calendar" size={16} />
                <span className="font-medium text-slate-800">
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

function OwnerCard({ owner }: { owner: PublicItemDetail["owner"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Chủ thiết bị</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm font-medium text-slate-900">{owner.fullName}</p>
        <p className="mt-3 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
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
  const viewerState: BookingViewerState = !user
    ? "guest"
    : user.role === "RENTER"
      ? "renter"
      : "non_renter";

  const description =
    detail.description ?? "Chưa có mô tả chi tiết cho thiết bị này.";

  return (
    <div className="page-width py-6 md:py-10">
      <nav aria-label="Điều hướng" className="mb-5 text-sm">
        <Link href="/items" className="text-link inline-flex items-center gap-1.5">
          <Icon name="arrow" size={16} className="rotate-180" />
          Danh sách tin cho thuê
        </Link>
      </nav>

      <header className="mb-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">{detail.category.name}</Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl">
          {detail.title}
        </h1>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-6">
          <PhotoGallery photos={detail.photos} title={detail.title} />
          <Card>
            <CardHeader>
              <CardTitle>Mô tả chi tiết</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {description}
              </p>
            </CardContent>
          </Card>
        </div>

        <aside className="flex flex-col gap-6">
          <BookingRequestForm
            itemId={detail.id}
            rateTiers={detail.rateTiers}
            replacementValueVnd={detail.replacementValueVnd}
            depositPercent={detail.deposit?.percent ?? null}
            availabilityWindows={detail.availabilityWindows}
            viewerState={viewerState}
          />
          <PriceCard rateTiers={detail.rateTiers} dailyPriceVnd={detail.dailyPriceVnd} />
          <DepositCard
            deposit={detail.deposit}
            replacementValueVnd={detail.replacementValueVnd}
          />
          <AvailabilityCard availabilityWindows={detail.availabilityWindows} />
          <OwnerCard owner={detail.owner} />
        </aside>
      </div>
    </div>
  );
}