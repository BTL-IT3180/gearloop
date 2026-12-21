import type { Role } from "@prisma/client";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge, Card, CardContent } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { UserReviewSummaryCard } from "@/features/reviews/UserReviewSummaryCard";
import { getCurrentUser } from "@/lib/auth";
import { AppError } from "@/server/errors";
import {
  getUserProfileReviewSummary,
  type UserProfileReviewSummaryView,
} from "@/server/services/review.service";

export const dynamic = "force-dynamic";

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Quản trị viên",
  OWNER: "Chủ thiết bị",
  RENTER: "Người thuê",
};

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { id } = await params;

  let profile: UserProfileReviewSummaryView;
  try {
    profile = await getUserProfileReviewSummary(user, id);
  } catch (error) {
    if (error instanceof AppError) {
      if (error.code === "ERR-USR-008" || error.code === "ERR-USR-011") {
        return (
          <div className="page-width max-w-xl space-y-6 py-8 sm:py-10">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--color-navy)]">
              Hồ sơ người dùng
            </h1>
            <Card>
              <CardContent className="space-y-4 py-6">
                <p role="alert" className="text-sm font-medium text-red-700">
                  {error.message}
                </p>
                <p className="text-xs leading-5 text-[var(--color-text-muted)]">
                  Điểm đánh giá tổng hợp chỉ hiển thị cho người có quyền xem hồ
                  sơ của tài khoản này.
                </p>
                <div>
                  <Link
                    href="/"
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] bg-white px-4 py-2 text-sm font-semibold text-[var(--color-navy)] transition-colors hover:bg-[var(--color-bg-base)]"
                  >
                    Về trang chủ
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        );
      }
      if (error.code === "ERR-USR-004") {
        notFound();
      }
    }
    throw error;
  }

  const isSelf = user.id === profile.user.id;
  const backHref =
    user.role === "OWNER"
      ? "/requests"
      : user.role === "ADMIN"
        ? "/admin/users"
        : "/bookings";
  const backLabel =
    user.role === "OWNER"
      ? "Về yêu cầu thuê"
      : user.role === "ADMIN"
        ? "Về quản lý người dùng"
        : "Về đơn thuê của tôi";

  return (
    <div className="page-width max-w-2xl space-y-6 py-8 sm:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href={backHref}
            className="inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-[var(--color-text-main)] hover:text-[var(--color-brand-hover)]"
          >
            <Icon name="arrow" size={16} className="rotate-180" />
            {backLabel}
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--color-navy)]">
            Hồ sơ người dùng — {profile.user.fullName}
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            {isSelf
              ? "Thông tin uy tín tổng hợp trên tài khoản của bạn."
              : "Thông tin hồ sơ và uy tín tổng hợp theo quyền truy cập của bạn."}
          </p>
        </div>
        <Badge variant="info" className="w-fit shrink-0">
          {ROLE_LABELS[profile.user.role]}
        </Badge>
      </div>

      <UserReviewSummaryCard summary={profile.summary} />
    </div>
  );
}
