import Image from "next/image";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import type { ConditionReportView as ConditionReportData } from "@/server/services/condition-report.service";

const dateTimeFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

function photoSource(value: string | null): string | null {
  if (
    value &&
    (/^\/(?![\\/])[^\\]*$/.test(value) ||
      (/^https?:\/\//i.test(value) && URL.canParse(value)))
  ) {
    return value;
  }
  return null;
}

function formatVnDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return dateTimeFormatter.format(date);
}

export function ConditionReportView({
  report,
}: {
  readonly report: ConditionReportData;
}) {
  const isPickup = report.phase === "PICKUP";
  const formattedCreatedAt = formatVnDateTime(report.createdAt);
  const formattedCapturedAt = report.capturedAt
    ? formatVnDateTime(report.capturedAt)
    : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>
              {isPickup
                ? "Biên bản nhận đồ (PICKUP)"
                : "Biên bản trả đồ (RETURN)"}
            </CardTitle>
            <p className="mt-1 text-xs leading-5 text-[var(--color-text-muted)]">
              Người lập:{" "}
              <strong className="text-[var(--color-navy)]">
                {report.reporter.fullName}
              </strong>
              {formattedCapturedAt ? (
                <>
                  {" · "}Thời điểm chụp ảnh:{" "}
                  <time
                    dateTime={report.capturedAt!}
                    className="font-medium text-[var(--color-navy)]"
                  >
                    {formattedCapturedAt}
                  </time>
                  {" · "}Xác nhận hệ thống:{" "}
                  <time dateTime={report.createdAt}>{formattedCreatedAt}</time>
                </>
              ) : (
                <>
                  {" · "}Thời điểm ghi nhận:{" "}
                  <time dateTime={report.createdAt}>{formattedCreatedAt}</time>
                </>
              )}
            </p>
          </div>
          <Badge variant="default" className="w-fit shrink-0">
            Đã khóa · Chỉ đọc
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {report.note && (
          <div className="rounded-lg bg-[var(--color-bg-base)] p-3 text-sm leading-6 text-[var(--color-text-main)]">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
              Ghi chú chung
            </span>
            <p className="mt-1 whitespace-pre-wrap break-words">{report.note}</p>
          </div>
        )}

        <ul className="space-y-4">
          {report.entries.map((entry) => {
            const src = photoSource(entry.photoUrl);
            return (
              <li
                key={entry.id}
                className="space-y-2 border-t border-[var(--color-border-subtle)] pt-4 first:border-t-0 first:pt-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--color-navy)]">
                    {entry.labelSnapshot}
                  </span>
                  <Badge
                    variant={entry.state === "OK" ? "success" : "warning"}
                    size="sm"
                  >
                    {entry.state === "OK" ? "Đạt (OK)" : "Có vấn đề (NOT_OK)"}
                  </Badge>
                </div>

                {entry.note && (
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[var(--color-text-main)]">
                    {entry.note}
                  </p>
                )}

                {src && (
                  <div className="overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)]">
                    <Image
                      src={src}
                      alt={`Ảnh minh chứng ${entry.labelSnapshot}`}
                      width={640}
                      height={400}
                      className="h-auto max-h-72 w-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
