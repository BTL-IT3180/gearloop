import { NextResponse } from "next/server";
import type { ApiFailure } from "@/lib/api-response";
import { getCurrentUser } from "@/lib/auth";
import { AppError } from "@/server/errors";
import { readConditionPhoto } from "@/server/services/upload.service";

export const dynamic = "force-dynamic";

type UploadFileContext = { params: Promise<{ filename: string }> };

export async function GET(_request: Request, ctx: UploadFileContext) {
  try {
    const user = await getCurrentUser();
    const { filename } = await ctx.params;
    const { bytes, contentType } = await readConditionPhoto(user, filename);

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=31536000, immutable",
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
