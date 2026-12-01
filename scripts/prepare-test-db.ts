import { spawnSync } from "node:child_process";
import {
  loadTestEnvironment,
  requireTestDatabaseUrl,
} from "../tests/helpers/test-database";

function run(args: string[], description: string): void {
  const result = spawnSync(process.execPath, args, {
    env: process.env,
    stdio: "inherit",
  });
  if (result.error || result.status !== 0) throw new Error(description);
}

async function prepare(): Promise<void> {
  // Load .env.test BEFORE importing @prisma/client so Prisma does not preload .env first.
  loadTestEnvironment();
  const testUrl = requireTestDatabaseUrl();
  const { PrismaClient } = await import("@prisma/client");
  const adminUrl = new URL(testUrl);
  adminUrl.pathname = "/postgres";
  adminUrl.searchParams.delete("schema");
  const admin = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });
  try {
    const databases = await admin.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = 'gearloop_test') AS exists
    `;
    if (!databases[0]?.exists) {
      await admin.$executeRawUnsafe('CREATE DATABASE "gearloop_test"');
      console.log("Đã tạo database local gearloop_test.");
    }
  } catch {
    throw new Error(
      "Không thể chuẩn bị gearloop_test. Kiểm tra PostgreSQL local, thông tin kết nối và quyền CREATE DATABASE.",
    );
  } finally {
    await admin.$disconnect();
  }
  run(
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    "Không thể migrate database test.",
  );
  run(
    ["node_modules/tsx/dist/cli.mjs", "src/db/seed.ts"],
    "Không thể seed database test.",
  );
}

prepare().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : "Không thể chuẩn bị database test.",
  );
  process.exitCode = 1;
});
