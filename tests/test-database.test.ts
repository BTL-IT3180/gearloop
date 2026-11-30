import {
  existsSync,
  mkdtempSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  loadTestEnvironment,
  requireTestDatabaseUrl,
} from "./helpers/test-database";

describe("test environment loading", () => {
  const key = "GEARLOOP_TEST_ENV_PROBE";
  const original = process.env[key];
  let directory: string | undefined;
  function fixture() {
    directory = mkdtempSync(path.join(tmpdir(), "gearloop-test-env-"));
    delete process.env[key];
    return directory;
  }
  afterEach(() => {
    if (original === undefined) delete process.env[key];
    else process.env[key] = original;
    if (directory) {
      for (const name of [".env", ".env.test"]) {
        const file = path.join(directory, name);
        if (existsSync(file)) unlinkSync(file);
      }
      rmdirSync(directory);
      directory = undefined;
    }
  });

  it("reads quoted values and Windows line endings from .env.test", () => {
    const dir = fixture();
    writeFileSync(path.join(dir, ".env.test"), `${key}="from test file"\r\n`);
    loadTestEnvironment(dir);
    expect(process.env[key]).toBe("from test file");
  });
  it("preserves an exported value over the test file", () => {
    const dir = fixture();
    writeFileSync(path.join(dir, ".env.test"), `${key}=from-file\n`);
    process.env[key] = "from-shell";
    loadTestEnvironment(dir);
    expect(process.env[key]).toBe("from-shell");
  });
  it("never falls back to the application .env when .env.test is absent", () => {
    const dir = fixture();
    writeFileSync(path.join(dir, ".env"), `${key}=application-value\n`);
    loadTestEnvironment(dir);
    expect(process.env[key]).toBeUndefined();
  });
});

describe("test database boundary", () => {
  it.each([
    "postgres://localhost:55432/gearloop_test",
    "postgresql://127.0.0.1:5432/gearloop_test?schema=public",
  ])("accepts a dedicated local test database: %s", (url) => {
    expect(requireTestDatabaseUrl(url).pathname).toBe("/gearloop_test");
  });

  it.each([
    "",
    "invalid-url",
    "postgresql://localhost:55432/gearloop",
    "postgresql://db.example.com/gearloop_test",
    "https://localhost/gearloop_test",
  ])("refuses missing, invalid or non-test targets: %s", (url) => {
    expect(() => requireTestDatabaseUrl(url)).toThrow();
  });

  it("does not disclose credentials when rejecting a target", () => {
    const url = "postgresql://test-user:private-value@db.example.com/gearloop";
    let message = "";
    try {
      requireTestDatabaseUrl(url);
    } catch (error) {
      if (error instanceof Error) message = error.message;
    }
    expect(message).toContain("gearloop_test");
    expect(message).not.toContain("test-user");
    expect(message).not.toContain("private-value");
    expect(message).not.toContain("db.example.com");
  });
});
