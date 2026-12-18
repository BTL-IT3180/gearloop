import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import {
  loadTestEnvironment,
  requireTestDatabaseUrl,
} from "../tests/helpers/test-database";

function run(
  args: string[],
  description: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const result = spawnSync(process.execPath, args, {
    env,
    stdio: "inherit",
  });
  if (result.error) {
    throw new Error(`${description}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${description} (exit code ${result.status ?? "unknown"}).`);
  }
}

async function main(): Promise<void> {
  loadTestEnvironment();
  const testUrl = requireTestDatabaseUrl();

  run(
    ["node_modules/prisma/build/index.js", "generate"],
    "Could not generate the Prisma Client for the isolated renter-booking E2E",
  );
  run(
    ["node_modules/tsx/dist/cli.mjs", "scripts/prepare-test-db.ts"],
    "Could not prepare the local gearloop_test database",
  );

  const schema = `booking_e2e_${randomUUID().replaceAll("-", "")}`;
  const scopedUrl = new URL(testUrl);
  scopedUrl.searchParams.set("schema", schema);
  const adminUrl = new URL(testUrl);
  adminUrl.searchParams.delete("schema");
  const admin = new PrismaClient({
    datasourceUrl: adminUrl.toString(),
  });
  let schemaCreated = false;

  try {
    await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    schemaCreated = true;
    const scopedEnvironment: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: scopedUrl.toString(),
      NODE_ENV: "test",
      AUTH_SECRET: process.env.AUTH_SECRET ?? "local-renter-booking-e2e-only",
      AUTH_TRUST_HOST: "true",
    };

    run(
      ["node_modules/prisma/build/index.js", "migrate", "deploy"],
      "Could not migrate the isolated renter-booking E2E schema",
      scopedEnvironment,
    );
    run(
      ["node_modules/tsx/dist/cli.mjs", "src/db/seed.ts"],
      "Could not seed the isolated renter-booking E2E schema",
      scopedEnvironment,
    );
    run(
      [
        "node_modules/@playwright/test/cli.js",
        "test",
        "e2e/renter-booking-journey.spec.ts",
        "--grep",
        "@real-booking",
      ],
      "The real-browser renter-booking proof failed",
      scopedEnvironment,
    );
  } finally {
    if (schemaCreated) {
      await admin.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    }
    await admin.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Renter-booking E2E failed.",
  );
  process.exitCode = 1;
});
