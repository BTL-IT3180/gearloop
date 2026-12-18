import Link from "next/link";
import { redirect } from "next/navigation";
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { Badge, Card, CardContent, EmptyState } from "@/components/ui";
import { ReviewClaimButton } from "@/features/disputes/ReviewClaimButton";
import { getCurrentUser } from "@/lib/auth";
import { listPendingClaims } from "@/server/services/claim-review.service";

export const dynamic = "force-dynamic";

export default async function DisputesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") return <ForbiddenState />;
  const claims = await listPendingClaims(user);

  return (
    <div className="page-width max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-bold">Khiếu nại</h1>
      {claims.length === 0 ? (
        <EmptyState title="Không có khiếu nại chờ xử lý" />
      ) : (
        <ul className="space-y-3">
          {claims.map(({ id, status, reason, booking }) => (
            <li key={id}>
              <Card>
                <CardContent className="flex flex-col justify-between gap-4 pt-6 sm:flex-row">
                  <div>
                    <Link href={`/disputes/${id}`} className="font-semibold underline">
                      #{id} · {booking.item.title}
                    </Link>
                    <p className="my-1 line-clamp-2 whitespace-pre-wrap break-words text-sm">{reason}</p>
                    <Badge variant={status === "OPEN" ? "warning" : "info"}>
                      {status === "OPEN" ? "Chờ xem xét" : "Đang xem xét"}
                    </Badge>
                  </div>
                  {status === "OPEN" && <ReviewClaimButton claimId={id} openDetail />}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
