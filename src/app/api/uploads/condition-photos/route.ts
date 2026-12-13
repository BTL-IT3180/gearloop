import { getCurrentUser } from "@/lib/auth";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { saveConditionPhoto } from "@/server/services/upload.service";

export const dynamic = "force-dynamic";

const UPLOAD_FIELDS = [
  "Ảnh thực tế hợp lệ (JPG/PNG ≤ 5MB, có dấu thời gian)",
] as const;

export const POST = withApi(async (req) => {
  const user = await getCurrentUser();

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    throw new AppError("ERR-USR-005", UPLOAD_FIELDS, 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new AppError("ERR-USR-005", UPLOAD_FIELDS, 400);
  }

  const capturedAt = formData.get("capturedAt");
  const bytes = new Uint8Array(await file.arrayBuffer());

  return saveConditionPhoto(user, {
    type: file.type,
    size: file.size,
    bytes,
    capturedAt,
  });
});
