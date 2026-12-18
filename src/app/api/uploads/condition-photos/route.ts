import { getCurrentUser } from "@/lib/auth";
import { MAX_CONDITION_PHOTO_BYTES } from "@/lib/validation/condition-report";
import { withApi } from "@/server/api/withApi";
import { AppError } from "@/server/errors";
import { saveConditionPhoto } from "@/server/services/upload.service";

export const dynamic = "force-dynamic";

const UPLOAD_FIELDS = [
  "Ảnh thực tế hợp lệ (JPG/PNG ≤ 5MB, có dấu thời gian)",
] as const;
const MAX_MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const MAX_UPLOAD_REQUEST_BYTES =
  MAX_CONDITION_PHOTO_BYTES + MAX_MULTIPART_OVERHEAD_BYTES;

async function readFileBytesWithLimit(
  file: File,
  maxBytes: number,
): Promise<Uint8Array> {
  if (file.size > maxBytes) {
    throw new AppError("ERR-USR-005", ["Ảnh dung lượng ≤ 5MB"], 400);
  }

  const reader = file.stream().getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new AppError("ERR-USR-005", ["Ảnh dung lượng ≤ 5MB"], 400);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export const POST = withApi(async (req) => {
  const user = await getCurrentUser();

  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_REQUEST_BYTES) {
      throw new AppError("ERR-USR-005", ["Ảnh dung lượng ≤ 5MB"], 400);
    }
  }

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

  const bookingId = formData.get("bookingId");
  const phase = formData.get("phase");
  const capturedAt = formData.get("capturedAt");
  const bytes = await readFileBytesWithLimit(file, MAX_CONDITION_PHOTO_BYTES);

  return saveConditionPhoto(user, {
    bookingId,
    phase,
    type: file.type,
    size: bytes.byteLength,
    bytes,
    capturedAt,
  });
});
