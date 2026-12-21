import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ForbiddenState } from "@/features/auth/ForbiddenState";
import { Badge, ButtonLink, Card, CardContent, CardHeader, CardTitle, EmptyState } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { ClaimContext, missingClaimReports } from "@/features/disputes/ClaimContext";
import { ReviewClaimButton } from "@/features/disputes/ReviewClaimButton";
import { ResolveClaimForm } from "@/features/disputes/ResolveClaimForm";
import { formatDateTime, formatVnd } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";
import { getClaimDetail } from "@/server/services/claim-review.service";
import { isValidConditionPhotoUrl } from "@/lib/validation/condition-report";

export const dynamic = "force-dynamic";

type Report = NonNullable<Awaited<ReturnType<typeof getClaimDetail>>>["booking"]["conditionReports"][number];

/** Chỉ hiển thị ảnh do hệ thống lưu (#281); URL ngoài của biên bản cũ không được tải vào trình duyệt. */
function photoSource(value: string | null): string | null {
  return value && isValidConditionPhotoUrl(value) ? value : null;
}

function ReportCard({ title, report, capturedAt }: { title: string; report?: Report; capturedAt?: string | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{title}</CardTitle>
        {report && (
          <div className="space-y-1 text-sm">
            {capturedAt && <p>Thời điểm chụp ảnh <time dateTime={capturedAt}>{formatDateTime(capturedAt)}</time></p>}
            <p>Xác nhận biên bản <time dateTime={report.createdAt.toISOString()}>{formatDateTime(report.createdAt)}</time></p>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {!report && (
          <EmptyState
            title={`Chưa có ${title.toLowerCase()}`}
            description="Biên bản sẽ hiện ở đây sau khi các bên xác nhận thông tin bàn giao."
            action={<ButtonLink href="/disputes" variant="outline">Về danh sách khiếu nại</ButtonLink>}
          />
        )}
        {report?.note && <p className="whitespace-pre-wrap break-words">{report.note}</p>}
        <ul className="space-y-3">
          {report?.entries.map((entry) => {
            const src = photoSource(entry.photoUrl);
            return (
              <li key={entry.id} className="space-y-2 border-t border-slate-200 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{entry.labelSnapshot}</span>
                  <Badge variant={entry.state === "OK" ? "success" : "warning"}>
                    {entry.state === "OK" ? "Đạt" : "Có vấn đề"}
                  </Badge>
                </div>
                {entry.note && <p className="whitespace-pre-wrap break-words">{entry.note}</p>}
                {entry.photoUrl && !src && (
                  <p className="break-all text-xs text-slate-500">
                    Ảnh liên kết ngoài (biên bản cũ, không do hệ thống lưu): {entry.photoUrl}
                  </p>
                )}
                {src && (
                  <Image src={src} alt={`Ảnh ${entry.labelSnapshot}`} width={480} height={320}
                    className="h-auto max-h-72 w-full rounded-lg object-contain" referrerPolicy="no-referrer" />
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

export default async function DisputePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") return <ForbiddenState />;
  const claim = await getClaimDetail(user, (await params).id);
  if (!claim) notFound();

  const { conditionReports, depositVnd, item } = claim.booking;
  const missingReports = missingClaimReports(conditionReports);

  return (
    <div className="page-width space-y-6 py-8">
      <Link
        href="/disputes"
        className="inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-[var(--color-text-main)] hover:text-[var(--color-brand-hover)]"
      >
        <Icon name="arrow" size={16} className="rotate-180" />
        Danh sách khiếu nại
      </Link>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Khiếu nại #{claim.id} · {item.title}</h1>
        <ClaimContext {...claim} />
        {claim.reportedEntryLabel && <p className="text-sm">Hạng mục khiếu nại · {claim.reportedEntryLabel}</p>}
        <p className="whitespace-pre-wrap break-words">
          <span className="font-medium">Lý do mở khiếu nại:</span> {claim.reason}
        </p>
        {claim.status === "OPEN" && <Badge variant="warning">Chờ xem xét</Badge>}
        {claim.status === "OPEN" && missingReports.length === 0 && <ReviewClaimButton claimId={claim.id} />}
        {claim.status === "UNDER_REVIEW" && <Badge variant="info">Đang xem xét</Badge>}
        {claim.status === "RESOLVED" && <Badge variant="success">Đã phân xử</Badge>}
        {claim.amountAwardedVnd !== null && (
          <p className="text-sm">
            Trừ cọc {formatVnd(claim.amountAwardedVnd)} · Hoàn lại tiền cọc {formatVnd(depositVnd - claim.amountAwardedVnd)}
          </p>
        )}
        {claim.resolutionReason && (
          <p className="whitespace-pre-wrap break-words text-sm">
            <span className="font-medium">Lý do phân xử:</span> {claim.resolutionReason}
          </p>
        )}
      </div>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        <ReportCard title="Biên bản nhận đồ" capturedAt={claim.capturedAtByPhase.PICKUP}
          report={conditionReports.find(({ phase }) => phase === "PICKUP")} />
        <ReportCard title="Biên bản trả đồ" capturedAt={claim.capturedAtByPhase.RETURN}
          report={conditionReports.find(({ phase }) => phase === "RETURN")} />
      </div>
      {claim.status !== "RESOLVED" && (missingReports.length === 0 ? (
        <ResolveClaimForm claimId={claim.id} depositVnd={depositVnd} />
      ) : (
        <aside aria-label="Chưa đủ biên bản" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Còn thiếu biên bản {missingReports.join(" và ")}.</p>
          <p>Chờ hai bên lập đủ biên bản rồi mới phân xử được.</p>
        </aside>
      ))}
    </div>
  );
}
