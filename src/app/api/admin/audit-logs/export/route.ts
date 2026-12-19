import { NextResponse } from "next/server";
import type { ApiFailure } from "@/lib/api-response";
import { getCurrentUser } from "@/lib/auth";
import { AppError } from "@/server/errors";
import { parseExportAuditLogQuery } from "@/lib/validation/admin-audit";
import { exportAdminAuditLogs } from "@/server/services/admin-audit-export.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  try {
    const user = await getCurrentUser();
    const { searchParams } = new URL(req.url);
    const query = parseExportAuditLogQuery(searchParams);

    const { stream, filename } = await exportAdminAuditLogs(user, query, {
      signal: req.signal,
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.message, code: error.code } satisfies ApiFailure,
        { status: error.status },
      );
    }
    console.error("[api] unhandled error");
    const fallback = new AppError("ERR-SYS-001");
    return NextResponse.json(
      { error: fallback.message, code: fallback.code } satisfies ApiFailure,
      { status: fallback.status },
    );
  }
}
