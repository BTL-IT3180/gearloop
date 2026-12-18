import { existsSync } from "node:fs";
import path from "node:path";

/** Only load the test file. Shell/CI variables retain precedence. */
export function loadTestEnvironment(directory = process.cwd()): void {
  const file = path.resolve(directory, ".env.test");
  if (!existsSync(file)) return;
  const exported = { ...process.env };
  process.loadEnvFile(file);
  for (const [key, value] of Object.entries(exported)) {
    if (value !== undefined) process.env[key] = value;
  }
}

/** Validate before any test query; never echo a connection string or credentials. */
export function requireTestDatabaseUrl(value = process.env.DATABASE_URL): URL {
  const raw = value?.trim();
  if (!raw) {
    throw new Error(
      "Thiếu DATABASE_URL cho test. Tạo .env.test trỏ tới database local gearloop_test, rồi chạy make test để migrate và seed.",
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(
      "DATABASE_URL cho test không phải URL hợp lệ. Kiểm tra .env.test.",
    );
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    url.pathname !== "/gearloop_test"
  ) {
    throw new Error(
      "Test DB chỉ được dùng PostgreSQL trên localhost/127.0.0.1 với database tên gearloop_test. Không dùng database ứng dụng; kiểm tra DATABASE_URL đã export và .env.test.",
    );
  }
  return url;
}
