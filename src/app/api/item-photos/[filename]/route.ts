import { NextResponse } from "next/server";
import type { ApiFailure } from "@/lib/api-response";
import { AppError } from "@/server/errors";
import { readItemPhoto } from "@/server/services/item-photo-upload.service";

export const dynamic = "force-dynamic";

type ItemPhotoContext = { params: Promise<{ filename: string }> };

export async function GET(_request: Request, ctx: ItemPhotoContext) {
  try {
    const { filename } = await ctx.params;
    const { bytes, contentType } = await readItemPhoto(filename);

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=31536000, immutable",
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
