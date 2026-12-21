import Link from "next/link";
import { redirect } from "next/navigation";
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { Badge, ButtonLink, Card, CardContent, EmptyState } from "@/components/ui";
import { ClaimContext, missingClaimReports } from "@/features/disputes/ClaimContext";
import { ReviewClaimButton } from "@/features/disputes/ReviewClaimButton";
import { formatDateTime, formatVnd } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";
import { listPendingClaims, listResolvedClaims } from "@/server/services/claim-review.service";

export const dynamic = "force-dynamic";

export default async function DisputesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") return <ForbiddenState />;

  const [claims, resolvedClaims] = await Promise.all([
    listPendingClaims(user),
    listResolvedClaims(user),
  ]);

  return (
    <div className="page-width max-w-4xl space-y-8 py-8">
      <h1 className="text-2xl font-bold">Khiếu nại</h1>

      <section className="space-y-4" aria-labelledby="pending-claims-heading">
        <h2 id="pending-claims-heading" className="text-lg font-semibold">
          Khiếu nại chờ xử lý
        </h2>
        {claims.length === 0 ? (
          <EmptyState
            title="Không có khiếu nại chờ xử lý"
            description="Khi người thuê hoặc chủ thiết bị mở khiếu nại, yêu cầu sẽ xuất hiện ở đây."
            action={<ButtonLink href="#resolved-claims-heading" variant="outline">Xem lịch sử phân xử</ButtonLink>}
          />
        ) : (
          <ul className="space-y-3">
            {claims.map((claim) => {
              const { id, status, reason, booking } = claim;
              return (
                <li key={id}>
                  <Card>
                    <CardContent className="flex flex-col justify-between gap-4 pt-6 sm:flex-row">
                      <div>
                        <Link href={`/disputes/${id}`} className="font-semibold underline">
                          #{id} · {booking.item.title}
                        </Link>
                        <ClaimContext {...claim} />
                        <p className="my-1 line-clamp-2 whitespace-pre-wrap break-words text-sm">
                          <span className="font-medium">Lý do mở khiếu nại:</span> {reason}
                        </p>
                        <Badge variant={status === "OPEN" ? "warning" : "info"}>
                          {status === "OPEN" ? "Chờ xem xét" : "Đang xem xét"}
                        </Badge>
                      </div>
                      {status === "OPEN" && missingClaimReports(booking.conditionReports).length === 0 && <ReviewClaimButton claimId={id} openDetail />}
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-4" aria-labelledby="resolved-claims-heading">
        <h2 id="resolved-claims-heading" className="text-lg font-semibold">
          Lịch sử khiếu nại đã giải quyết
        </h2>
        {resolvedClaims.length === 0 ? (
          <EmptyState
            title="Chưa có khiếu nại đã phân xử"
            description="Kết quả đã xác nhận sẽ được lưu ở đây để tra cứu lại."
            action={<ButtonLink href="#pending-claims-heading" variant="outline">Xem khiếu nại chờ xử lý</ButtonLink>}
          />
        ) : (
          <ul className="space-y-3">
            {resolvedClaims.map((claim) => {
              const awardedVnd = claim.amountAwardedVnd ?? 0;
              const refundedVnd = claim.booking.depositVnd - awardedVnd;
              return (
                <li key={claim.id}>
                  <Card>
                    <CardContent className="space-y-2 pt-6 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link href={`/disputes/${claim.id}`} className="font-semibold underline">
                          #{claim.id} · {claim.booking.item.title}
                        </Link>
                        <Badge variant="success">Đã phân xử</Badge>
                      </div>
                      <ClaimContext {...claim} />
                      <p className="tabular-nums">
                        Trừ cọc <strong>{formatVnd(awardedVnd)}</strong> · Hoàn lại{" "}
                        <strong>{formatVnd(refundedVnd)}</strong>
                        {claim.resolvedAt && (
                          <> · Lúc {formatDateTime(claim.resolvedAt)}</>
                        )}
                      </p>
                      <p className="whitespace-pre-wrap break-words">
                        <span className="font-medium">Lý do mở khiếu nại:</span> {claim.reason}
                      </p>
                      {claim.resolutionReason && (
                        <p className="whitespace-pre-wrap break-words">
                          <span className="font-medium">Lý do phân xử:</span> {claim.resolutionReason}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
